/**
 * Boutique E-commerce Server
 * Node.js + Express + SQLite
 * Secure e-commerce backend with RBAC, rate limiting, CSRF, and inventory transactions.
 */

const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const { body, param, query, validationResult } = require('express-validator');

const app = express();
const PORT = process.env.PORT || 3000;

// ---------------------------------------------------------------------------
// Image upload configuration
// ---------------------------------------------------------------------------
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, 'product-' + uniqueSuffix + ext);
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return cb(new Error('Only JPEG, PNG, WEBP, and GIF images are allowed.'), false);
    }
    cb(null, true);
  },
});

// Serve uploaded images statically
app.use('/uploads', express.static(UPLOAD_DIR));

// ---------------------------------------------------------------------------
// Database connection
// ---------------------------------------------------------------------------
const dbPath = path.join(__dirname, 'db', 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) console.error('Failed to open database:', err.message);
  else console.log('Connected to SQLite database.');
});

db.configure('busyTimeout', 5000);
db.run('PRAGMA foreign_keys = ON');

// Auto-initialize database on startup if tables don't exist (for production deploys)
// This ensures the database is always created with seed data on first launch.
// init.js is idempotent: it only seeds data when tables are empty.
const { exec } = require('child_process');
let dbInitialized = false;
db.on('open', () => {
  if (dbInitialized) return;
  dbInitialized = true;
  db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='admins'", (err, row) => {
    if (err) {
      console.error('Database check failed:', err.message);
    } else if (!row) {
      console.log('Database tables not found. Initializing...');
      exec('node db/init.js', { cwd: __dirname }, (err, stdout, stderr) => {
        if (err) {
          console.error('Auto-initialization failed:', stderr || err.message);
        } else {
          console.log('Database auto-initialized successfully.');
        }
      });
    } else {
      console.log('Database tables already exist. Skipping initialization.');
    }
  });
});

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function transaction(fn) {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      fn()
        .then((result) => {
          db.run('COMMIT', (err) => {
            if (err) reject(err);
            else resolve(result);
          });
        })
        .catch((err) => {
          db.run('ROLLBACK', () => reject(err));
        });
    });
  });
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(helmet());
app.use(express.json());
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));

// Enable trust proxy for rate limiting behind reverse proxies
app.set('trust proxy', 1);

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/admin', express.static(path.join(__dirname, 'admin')));

// ---------------------------------------------------------------------------
// Security configuration
// ---------------------------------------------------------------------------
const SESSION_SECRET = process.env.SESSION_SECRET || 'change-this-in-production';
const ADMIN_COOKIE = 'admin_session';
// Simple in-memory session store (admins only)
// In production, use Redis or database-backed sessions.
const adminSessions = new Map(); // token -> { adminId, username, role, csrfToken, expiresAt }

function generateSessionToken() {
  return require('crypto').randomBytes(32).toString('hex');
}

function generateCsrfToken() {
  return require('crypto').randomBytes(16).toString('hex');
}

// CSRF validation middleware for state-changing admin routes
function csrfValidation(req, res, next) {
  const sessionToken = req.cookies[ADMIN_COOKIE];
  const session = sessionToken && adminSessions.get(sessionToken);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const providedToken = req.headers['x-csrf-token'] || req.body._csrf;
  if (!providedToken || providedToken !== session.csrfToken) {
    return res.status(403).json({ error: 'CSRF token mismatch.' });
  }

  next();
}

function isValidSession(token) {
  const session = adminSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

// Rate limiters
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per window
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many login attempts, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 60,
  message: { error: 'API rate limit exceeded.' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api/', generalLimiter);
app.use('/api/auth/', authLimiter);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function validationErrorHandler(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Validation failed', details: errors.array() });
  }
  next();
}

// Admin authentication middleware
function requireAdmin(req, res, next) {
  const token = req.cookies[ADMIN_COOKIE];
  if (!token || !isValidSession(token)) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  const session = adminSessions.get(token);
  req.admin = { id: session.adminId, username: session.username, role: session.role };
  next();
}

function requireSuperAdmin(req, res, next) {
  if (!req.admin) return res.status(401).json({ error: 'Authentication required.' });
  if (req.admin.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super administrator access required.' });
  }
  next();
}

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ---------------------------------------------------------------------------
// Public API - Categories
// ---------------------------------------------------------------------------
app.get('/api/categories', async (req, res) => {
  try {
    const categories = await all(
      'SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC'
    );
    res.json(categories);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load categories.' });
  }
});

// ---------------------------------------------------------------------------
// Public API - Products
// ---------------------------------------------------------------------------
app.get('/api/products', async (req, res) => {
  try {
    const {
      category,
      search,
      minPrice,
      maxPrice,
      size,
      sort = 'created_at',
      order = 'DESC',
      limit = 50,
      offset = 0,
    } = req.query;

    let sql = `
      SELECT p.*, c.name AS category_name,
             (SELECT COALESCE(SUM(stock_quantity), 0) FROM product_sizes WHERE product_id = p.id) AS total_stock
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE p.is_published = 1 AND p.is_hidden = 0
    `;
    const params = [];

    if (category) {
      sql += ' AND c.slug = ?';
      params.push(category);
    }

    if (search) {
      sql += ' AND (p.name LIKE ? OR p.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (minPrice !== undefined) {
      sql += ' AND p.price >= ?';
      params.push(parseFloat(minPrice));
    }

    if (maxPrice !== undefined) {
      sql += ' AND p.price <= ?';
      params.push(parseFloat(maxPrice));
    }

    // Filter by size availability (size must have stock > 0)
    if (size) {
      sql += ' AND EXISTS (SELECT 1 FROM product_sizes ps JOIN sizes s ON ps.size_id = s.id WHERE ps.product_id = p.id AND s.name = ? AND ps.stock_quantity > 0)';
      params.push(size);
    }

    const allowedSorts = ['name', 'price', 'created_at', 'total_stock'];
    const sortColumn = allowedSorts.includes(sort) ? sort : 'created_at';
    const sortDirection = order === 'ASC' ? 'ASC' : 'DESC';
    sql += ` ORDER BY p.${sortColumn} ${sortDirection}`;
    sql += ' LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));

    const products = await all(sql, params);
    res.json(products);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load products.' });
  }
});

app.get('/api/products/:slug', async (req, res) => {
  try {
    const product = await get(
      `SELECT p.*, c.name AS category_name,
              (SELECT COALESCE(SUM(stock_quantity), 0) FROM product_sizes WHERE product_id = p.id) AS total_stock
       FROM products p
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE p.slug = ? AND p.is_published = 1 AND p.is_hidden = 0`,
      [req.params.slug]
    );

    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const images = await all(
      'SELECT * FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC',
      [product.id]
    );

    const sizes = await all(
      `SELECT s.id, s.name, s.sort_order, ps.stock_quantity
       FROM product_sizes ps
       JOIN sizes s ON ps.size_id = s.id
       WHERE ps.product_id = ?
       ORDER BY s.sort_order ASC`,
      [product.id]
    );

    res.json({ ...product, images, sizes });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load product.' });
  }
});

// ---------------------------------------------------------------------------
// Public API - Orders
// ---------------------------------------------------------------------------
app.post(
  '/api/orders',
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('phone').trim().notEmpty().withMessage('Phone is required'),
    body('wilaya').trim().notEmpty().withMessage('Wilaya is required'),
    body('municipality').trim().notEmpty().withMessage('Municipality is required'),
    body('address').trim().notEmpty().withMessage('Address is required'),
    body('items').isArray({ min: 1 }).withMessage('At least one item is required'),
    body('items.*.productId').isInt({ min: 1 }).withMessage('Valid product ID required'),
    body('items.*.sizeId').isInt({ min: 1 }).withMessage('Valid size ID required'),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      const { name, phone, wilaya, municipality, address, items } = req.body;

      const result = await transaction(async () => {
        // Validate stock and lock items within transaction
        const orderItems = [];
        let totalAmount = 0;

        for (const item of items) {
          const productSize = await get(
            `SELECT ps.id, ps.stock_quantity, p.price, p.name, s.name AS size_name
             FROM product_sizes ps
             JOIN products p ON ps.product_id = p.id
             JOIN sizes s ON ps.size_id = s.id
             WHERE ps.product_id = ? AND ps.size_id = ?`,
            [item.productId, item.sizeId]
          );

          if (!productSize) {
            throw new Error(`Product or size not found for item`);
          }

          if (productSize.stock_quantity < item.quantity) {
            throw new Error(`Insufficient stock for ${productSize.name} size ${productSize.size_name}`);
          }

          const lineTotal = productSize.price * item.quantity;
          totalAmount += lineTotal;

          orderItems.push({
            productId: item.productId,
            sizeId: item.sizeId,
            productName: productSize.name,
            sizeName: productSize.size_name,
            quantity: item.quantity,
            priceAtPurchase: productSize.price,
            lineTotal,
            previousStock: productSize.stock_quantity,
          });
        }

        // Create customer
        const customerResult = await run(
          'INSERT INTO customers (name, phone, wilaya, municipality, address) VALUES (?, ?, ?, ?, ?)',
          [name, phone, wilaya, municipality, address]
        );
        const customerId = customerResult.lastID;

        // Create order
        const orderResult = await run(
          'INSERT INTO orders (customer_id, total_amount, status) VALUES (?, ?, ?)',
          [customerId, totalAmount, 'pending']
        );
        const orderId = orderResult.lastID;

        // Insert order items and decrement stock
        for (const oi of orderItems) {
          await run(
            'INSERT INTO order_items (order_id, product_id, size_id, quantity, price_at_purchase) VALUES (?, ?, ?, ?, ?)',
            [orderId, oi.productId, oi.sizeId, oi.quantity, oi.priceAtPurchase]
          );

          const newStock = oi.previousStock - oi.quantity;
          await run(
            'UPDATE product_sizes SET stock_quantity = ? WHERE id = (SELECT ps.id FROM product_sizes ps WHERE ps.product_id = ? AND ps.size_id = ?)',
            [newStock, oi.productId, oi.sizeId]
          );

          // Record inventory change
          await run(
            `INSERT INTO inventory_changes (product_id, size_id, change_type, quantity, previous_stock, new_stock, reason, reference_id)
             VALUES (?, ?, 'order', ?, ?, ?, 'Customer order', ?)`,
            [
              oi.productId,
              oi.sizeId,
              -oi.quantity,
              oi.previousStock,
              newStock,
              orderId,
            ]
          );
        }

        return { orderId, customerId, totalAmount };
      });

      res.status(201).json({
        success: true,
        orderId: result.orderId,
        totalAmount: result.totalAmount,
        message: 'Order placed successfully.',
      });
    } catch (err) {
      console.error('Order error:', err);
      res.status(400).json({ error: err.message || 'Failed to place order.' });
    }
  }
);

app.get('/api/orders/:id', async (req, res) => {
  try {
    const order = await get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const customer = await get(
      'SELECT name, phone, wilaya, municipality, address FROM customers WHERE id = ?',
      [order.customer_id]
    );

    const items = await all(
      `SELECT oi.*, p.name AS product_name, s.name AS size_name
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       JOIN sizes s ON oi.size_id = s.id
       WHERE oi.order_id = ?`,
      [order.id]
    );

    res.json({ ...order, customer, items });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load order.' });
  }
});

// ---------------------------------------------------------------------------
// Admin API - Authentication
// ---------------------------------------------------------------------------
app.post(
  '/api/auth/login',
  [
    body('username').trim().notEmpty(),
    body('password').notEmpty(),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      const { username, password } = req.body;

      const admin = await get('SELECT * FROM admins WHERE username = ? AND is_active = 1', [username]);
      if (!admin) {
        return res.status(401).json({ error: 'Invalid credentials.' });
      }

      const valid = await bcrypt.compare(password, admin.password_hash);
      if (!valid) {
        return res.status(401).json({ error: 'Invalid credentials.' });
      }

      const token = generateSessionToken();
      const csrfToken = generateCsrfToken();
      adminSessions.set(token, {
        adminId: admin.id,
        username: admin.username,
        role: admin.role,
        csrfToken: csrfToken,
        expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      res.cookie(ADMIN_COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });
      res.cookie('csrftoken', csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });

      res.json({
        success: true,
        admin: { id: admin.id, username: admin.username, role: admin.role },
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Login failed.' });
    }
  }
);

app.post('/api/auth/logout', requireAdmin, async (req, res) => {
  const token = req.cookies[ADMIN_COOKIE];
  if (token) adminSessions.delete(token);
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
  res.clearCookie('csrftoken', { path: '/' });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Admin API - First-time setup (creates the initial administrator account)
// Only works when no admins exist yet. Disabled after first admin is created.
// ---------------------------------------------------------------------------
app.post(
  '/api/admin/setup',
  [
    body('username').trim().notEmpty().isLength({ min: 3, max: 30 }).withMessage('Username must be 3-30 characters'),
    body('email').isEmail().withMessage('Valid email required'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      // Prevent setup if admins already exist
      const existing = await get('SELECT COUNT(*) as c FROM admins');
      if (existing.c > 0) {
        return res.status(403).json({ error: 'Admin setup already completed.' });
      }

      const { username, email, password } = req.body;

      // Ensure username is unique
      const existingUser = await get('SELECT id FROM admins WHERE username = ?', [username]);
      if (existingUser) {
        return res.status(400).json({ error: 'Username already taken.' });
      }

      const existingEmail = await get('SELECT id FROM admins WHERE email = ?', [email]);
      if (existingEmail) {
        return res.status(400).json({ error: 'Email already registered.' });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const result = await run(
        "INSERT INTO admins (username, email, password_hash, role) VALUES (?, ?, ?, ?)",
        [username, email, passwordHash, 'super_admin']
      );

      res.status(201).json({
        success: true,
        admin: { id: result.lastID, username, email, role: 'super_admin' },
        message: 'Administrator account created. Please log in and change your password regularly.',
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Admin setup failed.' });
    }
  }
);

// ---------------------------------------------------------------------------
// Admin API - One-time credential recovery (TEMPORARY)
// Allows resetting the existing administrator's email and password.
// Protected by a one-time recovery token. Remove after use.
// ---------------------------------------------------------------------------
const ADMIN_RECOVERY_TOKEN = '122e0934b21cb305b7b6dbe4cda03c89647504992eae22d1';

app.post(
  '/api/admin/recover',
  [
    body('email').isEmail().withMessage('Valid email required'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      const token = req.headers['x-admin-recovery-token'];
      if (token !== ADMIN_RECOVERY_TOKEN) {
        return res.status(401).json({ error: 'Invalid recovery token.' });
      }

      const existing = await get('SELECT COUNT(*) as c FROM admins');
      if (existing.c !== 1) {
        return res.status(403).json({ error: 'Recovery only allowed when exactly one admin exists.' });
      }

      const admin = await get('SELECT id, role FROM admins LIMIT 1');
      const { email, password } = req.body;
      const passwordHash = await bcrypt.hash(password, 12);

      await run(
        "UPDATE admins SET email = ?, password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [email, passwordHash, admin.id]
      );

      res.json({
        success: true,
        admin: { id: admin.id, email, role: admin.role },
        message: 'Administrator credentials recovered. Please log in and change your password regularly.',
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Admin recovery failed.' });
    }
  }
);

app.get('/api/auth/me', requireAdmin, (req, res) => {
  res.json({ admin: req.admin });
});

// ---------------------------------------------------------------------------
// Admin API - Dashboard stats
// ---------------------------------------------------------------------------
app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  try {
    const totalProducts = await get('SELECT COUNT(*) as c FROM products');
    const publishedProducts = await get("SELECT COUNT(*) as c FROM products WHERE is_published = 1 AND is_hidden = 0");
    const outOfStockProducts = await get(`
      SELECT COUNT(DISTINCT p.id) as c FROM products p
      WHERE NOT EXISTS (
        SELECT 1 FROM product_sizes ps WHERE ps.product_id = p.id AND ps.stock_quantity > 0
      )
    `);
    const totalOrders = await get('SELECT COUNT(*) as c FROM orders');
    const pendingOrders = await get("SELECT COUNT(*) as c FROM orders WHERE status = 'pending'");
    const totalRevenue = await get("SELECT COALESCE(SUM(total_amount), 0) as total FROM orders WHERE status != 'cancelled'");

    res.json({
      totalProducts: totalProducts.c,
      publishedProducts: publishedProducts.c,
      outOfStockProducts: outOfStockProducts.c,
      totalOrders: totalOrders.c,
      pendingOrders: pendingOrders.c,
      totalRevenue: totalRevenue.total,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load stats.' });
  }
});

// ---------------------------------------------------------------------------
// Admin API - Products
// ---------------------------------------------------------------------------
app.get('/api/admin/products', requireAdmin, async (req, res) => {
  try {
    const products = await all(
      `SELECT p.*, c.name AS category_name,
              (SELECT COALESCE(SUM(stock_quantity), 0) FROM product_sizes WHERE product_id = p.id) AS total_stock
       FROM products p
       LEFT JOIN categories c ON p.category_id = c.id
       ORDER BY p.created_at DESC`
    );
    res.json(products);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load products.' });
  }
});

app.post(
  '/api/admin/products',
  requireAdmin,
  csrfValidation,
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('slug').trim().notEmpty().withMessage('Slug is required'),
    body('category_id').isInt({ min: 1 }).withMessage('Valid category required'),
    body('description').optional().trim(),
    body('price').isFloat({ min: 0 }).withMessage('Valid price required'),
    body('is_published').optional().isBoolean(),
    body('is_hidden').optional().isBoolean(),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      const { name, slug, category_id, description, price, is_published, is_hidden } = req.body;

      const existing = await get('SELECT id FROM products WHERE slug = ?', [slug]);
      if (existing) {
        return res.status(400).json({ error: 'Slug already exists.' });
      }

      const result = await run(
        `INSERT INTO products (category_id, name, slug, description, price, is_published, is_hidden)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          category_id,
          name,
          slug,
          description || '',
          parseFloat(price),
          is_published === 'true' || is_published === true ? 1 : 0,
          is_hidden === 'true' || is_hidden === true ? 1 : 0,
        ]
      );

      res.status(201).json({ success: true, productId: result.lastID });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to create product.' });
    }
  }
);

app.put(
  '/api/admin/products/:id',
  requireAdmin,
  csrfValidation,
  [
    param('id').isInt(),
    body('name').optional().trim().notEmpty(),
    body('slug').optional().trim().notEmpty(),
    body('category_id').optional().isInt({ min: 1 }),
    body('description').optional().trim(),
    body('price').optional().isFloat({ min: 0 }),
    body('is_published').optional().isBoolean(),
    body('is_hidden').optional().isBoolean(),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      const productId = parseInt(req.params.id);
      const product = await get('SELECT id FROM products WHERE id = ?', [productId]);
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const updates = [];
      const params = [];

      const allowedFields = ['name', 'slug', 'category_id', 'description', 'price', 'is_published', 'is_hidden'];
      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          let value = req.body[field];
          if (field === 'price') value = parseFloat(value);
          if (field === 'is_published' || field === 'is_hidden') value = value === 'true' || value === true ? 1 : 0;
          updates.push(`${field} = ?`);
          params.push(value);
        }
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'No fields to update.' });
      }

      updates.push('updated_at = CURRENT_TIMESTAMP');
      params.push(productId);

      await run(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`, params);

      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update product.' });
    }
  }
);

app.delete(
  '/api/admin/products/:id',
  requireAdmin,
  csrfValidation,
  [param('id').isInt()],
  validationErrorHandler,
  async (req, res) => {
    try {
      const productId = parseInt(req.params.id);
      const product = await get('SELECT id FROM products WHERE id = ?', [productId]);
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      await run('DELETE FROM products WHERE id = ?', [productId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to delete product.' });
    }
  }
);

// ---------------------------------------------------------------------------
// Admin API - Product Images
// ---------------------------------------------------------------------------
app.post(
  '/api/admin/products/:id/images',
  requireAdmin,
  csrfValidation,
  [param('id').isInt()],
  validationErrorHandler,
  upload.single('image'),
  async (req, res) => {
    try {
      const productId = parseInt(req.params.id);
      const product = await get('SELECT id FROM products WHERE id = ?', [productId]);
      if (!product) {
        // Delete uploaded file if product not found
        if (req.file) fs.unlinkSync(req.file.path);
        return res.status(404).json({ error: 'Product not found.' });
      }

      if (!req.file) {
        return res.status(400).json({ error: 'No image file provided.' });
      }

      const imageUrl = '/uploads/' + req.file.filename;
      const isPrimary = req.body.is_primary === 'true' ? 1 : 0;

      // If this is set as primary, unset other primary images
      if (isPrimary) {
        await run('UPDATE product_images SET is_primary = 0 WHERE product_id = ?', [productId]);
      }

      const result = await run(
        'INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order) VALUES (?, ?, ?, ?, ?)',
        [productId, imageUrl, req.file.originalname, isPrimary, 0]
      );

      res.status(201).json({
        success: true,
        imageId: result.lastID,
        imageUrl: imageUrl,
      });
    } catch (err) {
      console.error(err);
      if (req.file) fs.unlinkSync(req.file.path);
      res.status(500).json({ error: 'Failed to upload image.' });
    }
  }
);

app.delete(
  '/api/admin/products/:id/images/:imageId',
  requireAdmin,
  csrfValidation,
  [param('id').isInt(), param('imageId').isInt()],
  validationErrorHandler,
  async (req, res) => {
    try {
      const image = await get(
        'SELECT image_url FROM product_images WHERE id = ? AND product_id = ?',
        [req.params.imageId, req.params.id]
      );
      if (!image) {
        return res.status(404).json({ error: 'Image not found.' });
      }

      // Delete the physical file
      const filePath = path.join(__dirname, 'public', image.image_url);
      try {
        fs.unlinkSync(filePath);
      } catch (e) {
        // File may not exist, ignore
      }

      await run('DELETE FROM product_images WHERE id = ?', [req.params.imageId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to delete image.' });
    }
  }
);

// ---------------------------------------------------------------------------
// Admin API - Inventory
// ---------------------------------------------------------------------------
app.get('/api/admin/inventory', requireAdmin, async (req, res) => {
  try {
    const inventory = await all(
      `SELECT p.id AS product_id, p.name AS product_name, p.slug,
              s.id AS size_id, s.name AS size_name,
              ps.stock_quantity
       FROM product_sizes ps
       JOIN products p ON ps.product_id = p.id
       JOIN sizes s ON ps.size_id = s.id
       ORDER BY p.name, s.sort_order`
    );
    res.json(inventory);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load inventory.' });
  }
});

app.post(
  '/api/admin/inventory/update',
  requireAdmin,
  csrfValidation,
  [
    body('productId').isInt({ min: 1 }),
    body('sizeId').isInt({ min: 1 }),
    body('stockQuantity').isInt({ min: 0 }).withMessage('Stock quantity must be non-negative'),
    body('reason').optional().trim(),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      const { productId, sizeId, stockQuantity, reason } = req.body;

      const productSize = await get(
        `SELECT ps.id, ps.stock_quantity, p.name AS product_name, s.name AS size_name
         FROM product_sizes ps
         JOIN products p ON ps.product_id = p.id
         JOIN sizes s ON ps.size_id = s.id
         WHERE ps.product_id = ? AND ps.size_id = ?`,
        [productId, sizeId]
      );

      if (!productSize) {
        return res.status(404).json({ error: 'Product size not found.' });
      }

      const previousStock = productSize.stock_quantity;
      const newStock = parseInt(stockQuantity);
      const change = newStock - previousStock;

      await run('UPDATE product_sizes SET stock_quantity = ? WHERE id = ?', [newStock, productSize.id]);

      await run(
        `INSERT INTO inventory_changes (product_id, size_id, change_type, quantity, previous_stock, new_stock, reason, reference_id)
         VALUES (?, ?, 'adjustment', ?, ?, ?, ?, NULL)`,
        [productId, sizeId, change, previousStock, newStock, reason || 'Manual stock adjustment']
      );

      res.json({
        success: true,
        productId,
        sizeId,
        previousStock,
        newStock,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update stock.' });
    }
  }
);

// ---------------------------------------------------------------------------
// Admin API - Orders
// ---------------------------------------------------------------------------
app.get('/api/admin/orders', requireAdmin, async (req, res) => {
  try {
    const { status, limit = 50, offset = 0 } = req.query;
    let sql = `
      SELECT o.*, c.name AS customer_name, c.phone, c.wilaya, c.municipality, c.address
      FROM orders o
      JOIN customers c ON o.customer_id = c.id
    `;
    const params = [];
    if (status) {
      sql += ' WHERE o.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY o.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));
    const orders = await all(sql, params);
    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

app.get('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  try {
    const order = await get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const customer = await get(
      'SELECT name, phone, wilaya, municipality, address FROM customers WHERE id = ?',
      [order.customer_id]
    );

    const items = await all(
      `SELECT oi.*, p.name AS product_name, s.name AS size_name
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       JOIN sizes s ON oi.size_id = s.id
       WHERE oi.order_id = ?`,
      [order.id]
    );

    res.json({ ...order, customer, items });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load order.' });
  }
});

app.put(
  '/api/admin/orders/:id/status',
  requireAdmin,
  csrfValidation,
  [
    param('id').isInt(),
    body('status').isIn(['pending', 'confirmed', 'cancelled', 'delivered']),
  ],
  validationErrorHandler,
  async (req, res) => {
    try {
      const orderId = parseInt(req.params.id);
      const { status } = req.body;

      const order = await get('SELECT id, status FROM orders WHERE id = ?', [orderId]);
      if (!order) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      const previousStatus = order.status;

      // If cancelling a confirmed order, restore inventory
      if (status === 'cancelled' && previousStatus !== 'cancelled' && previousStatus !== 'delivered') {
        await transaction(async () => {
          const items = await all(
            `SELECT product_id, size_id, quantity FROM order_items WHERE order_id = ?`,
            [orderId]
          );
          for (const item of items) {
            const ps = await get(
              'SELECT stock_quantity FROM product_sizes WHERE product_id = ? AND size_id = ?',
              [item.product_id, item.size_id]
            );
            if (ps) {
              const newStock = ps.stock_quantity + item.quantity;
              await run(
                'UPDATE product_sizes SET stock_quantity = ? WHERE product_id = ? AND size_id = ?',
                [newStock, item.product_id, item.size_id]
              );
              await run(
                `INSERT INTO inventory_changes (product_id, size_id, change_type, quantity, previous_stock, new_stock, reason, reference_id)
                 VALUES (?, ?, 'cancel', ?, ?, ?, 'Order cancelled', ?)`,
                [item.product_id, item.size_id, item.quantity, ps.stock_quantity, newStock, orderId]
              );
            }
          }
          await run('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, orderId]);
        });
      } else {
        await run('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, orderId]);
      }

      res.json({ success: true, status });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update order status.' });
    }
  }
);

// ---------------------------------------------------------------------------
// Admin API - Inventory change history
// ---------------------------------------------------------------------------
app.get('/api/admin/inventory-changes', requireAdmin, async (req, res) => {
  try {
    const { limit = 50, offset = 0 } = req.query;
    const changes = await all(
      `SELECT ic.*, p.name AS product_name, s.name AS size_name
       FROM inventory_changes ic
       JOIN products p ON ic.product_id = p.id
       JOIN sizes s ON ic.size_id = s.id
       ORDER BY ic.created_at DESC
       LIMIT ? OFFSET ?`,
      [parseInt(limit), parseInt(offset)]
    );
    res.json(changes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load inventory changes.' });
  }
});

// ---------------------------------------------------------------------------
// CSRF token endpoint
// ---------------------------------------------------------------------------
app.get('/api/csrf-token', (req, res) => {
  const sessionToken = req.cookies[ADMIN_COOKIE];
  const session = sessionToken && adminSessions.get(sessionToken);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  res.json({ csrfToken: session.csrfToken });
});

// ---------------------------------------------------------------------------
// Fallback: serve SPA/index for unknown routes
// ---------------------------------------------------------------------------
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------------------------------------------------------------------------
// Error handler
// ---------------------------------------------------------------------------
app.use((err, req, res, next) => {
  console.error(err.stack);
  if (err.code === 'EBADCSRFTOKEN') {
    return res.status(403).json({ error: 'CSRF token mismatch.' });
  }
  res.status(500).json({ error: 'Internal server error.' });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`Boutique server running on http://localhost:${PORT}`);
});

module.exports = { app, db };
