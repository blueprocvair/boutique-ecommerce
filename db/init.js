const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, 'database.sqlite');
const schemaPath = path.join(__dirname, 'schema.sql');

const db = new sqlite3.Database(dbPath);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function exec(sql) {
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

async function init() {
  // Apply schema
  const schema = fs.readFileSync(schemaPath, 'utf8');
  await exec(schema);
  console.log('Schema applied.');

  // Seed sizes if empty
  const existingSizes = await all('SELECT COUNT(*) as c FROM sizes');
  if (existingSizes[0].c === 0) {
    await run("INSERT INTO sizes (name, sort_order) VALUES ('S', 1), ('M', 2), ('L', 3), ('XL', 4)");
    console.log('Sizes seeded.');
  }

  // Seed categories if empty
  const existingCats = await all('SELECT COUNT(*) as c FROM categories');
  if (existingCats[0].c === 0) {
    await run(
      "INSERT INTO categories (name, slug, description, sort_order) VALUES " +
      "('Dresses', 'dresses', 'Elegant dresses for every occasion', 1), " +
      "('Tops', 'tops', 'Stylish tops and blouses', 2), " +
      "('Bottoms', 'bottoms', 'Trousers, skirts and jeans', 3), " +
      "('Outerwear', 'outerwear', 'Coats, jackets and blazers', 4)"
    );
    console.log('Categories seeded.');
  }

  // Seed admin if none exists
  const existingAdmins = await all('SELECT COUNT(*) as c FROM admins');
  if (existingAdmins[0].c === 0) {
    const passwordHash = await bcrypt.hash('Admin@2026!', 12);
    await run(
      "INSERT INTO admins (username, email, password_hash, role) VALUES (?, ?, ?, ?)",
      ['admin', 'admin@boutique.demo', passwordHash, 'super_admin']
    );
    console.log('Default admin created: username=admin, password=Admin@2026!');
  }

  // Seed demo products if empty
  const existingProducts = await all('SELECT COUNT(*) as c FROM products');
  if (existingProducts[0].c === 0) {
    const products = [
      {
        category: 'Dresses',
        name: 'Elegant Evening Dress',
        slug: 'elegant-evening-dress',
        description: 'A sophisticated evening dress perfect for special occasions. Flowing silhouette with delicate detailing.',
        price: 149.99,
        sizes: { S: 4, M: 0, L: 5, XL: 3 },
        images: [
          { url: '/images/demo/dress1.jpg', alt: 'Elegant Evening Dress', primary: true },
          { url: '/images/demo/dress1-2.jpg', alt: 'Elegant Evening Dress side view', primary: false }
        ]
      },
      {
        category: 'Tops',
        name: 'Silk Blouse',
        slug: 'silk-blouse',
        description: 'Luxurious silk blouse with a classic collar and elegant cuffs. Timeless wardrobe staple.',
        price: 79.50,
        sizes: { S: 6, M: 8, L: 4, XL: 2 },
        images: [
          { url: '/images/demo/blouse1.jpg', alt: 'Silk Blouse', primary: true }
        ]
      },
      {
        category: 'Bottoms',
        name: 'High-Waist Trousers',
        slug: 'high-waist-trousers',
        description: 'Tailored high-waist trousers in a flattering cut. Perfect for office or evening wear.',
        price: 95.00,
        sizes: { S: 3, M: 7, L: 6, XL: 4 },
        images: [
          { url: '/images/demo/trousers1.jpg', alt: 'High-Waist Trousers', primary: true }
        ]
      },
      {
        category: 'Outerwear',
        name: 'Wool Blend Coat',
        slug: 'wool-blend-coat',
        description: 'Warm wool-blend coat with a structured silhouette. Ideal for cooler weather.',
        price: 199.00,
        sizes: { S: 2, M: 5, L: 3, XL: 1 },
        images: [
          { url: '/images/demo/coat1.jpg', alt: 'Wool Blend Coat', primary: true }
        ]
      },
      {
        category: 'Dresses',
        name: 'Summer Floral Dress',
        slug: 'summer-floral-dress',
        description: 'Light and airy floral print dress for sunny days. Comfortable and feminine.',
        price: 89.00,
        sizes: { S: 5, M: 6, L: 0, XL: 4 },
        images: [
          { url: '/images/demo/dress2.jpg', alt: 'Summer Floral Dress', primary: true }
        ]
      },
      {
        category: 'Tops',
        name: 'Knit Sweater',
        slug: 'knit-sweater',
        description: 'Cozy knit sweater in a soft blend. Relaxed fit for everyday comfort.',
        price: 65.00,
        sizes: { S: 0, M: 0, L: 0, XL: 0 },
        images: [
          { url: '/images/demo/sweater1.jpg', alt: 'Knit Sweater', primary: true }
        ]
      },
    ];

    const sizeMap = {};
    const sizes = await all('SELECT id, name FROM sizes');
    for (const s of sizes) sizeMap[s.name] = s.id;

    const catMap = {};
    const cats = await all('SELECT id, name FROM categories');
    for (const c of cats) catMap[c.name] = c.id;

    for (const p of products) {
      const catId = catMap[p.category];
      const result = await run(
        "INSERT INTO products (category_id, name, slug, description, price, is_published) VALUES (?, ?, ?, ?, ?, 1)",
        [catId, p.name, p.slug, p.description, p.price]
      );
      const productId = result.lastID;

      for (const img of p.images) {
        await run(
          "INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order) VALUES (?, ?, ?, ?, ?)",
          [productId, img.url, img.alt, img.primary ? 1 : 0, img.primary ? 0 : 1]
        );
      }

      for (const [sizeName, qty] of Object.entries(p.sizes)) {
        const sizeId = sizeMap[sizeName];
        await run(
          "INSERT INTO product_sizes (product_id, size_id, stock_quantity) VALUES (?, ?, ?)",
          [productId, sizeId, qty]
        );
      }
    }
    console.log('Demo products seeded.');
  }

  console.log('Database initialization complete.');
  db.close();
}

init().catch((err) => {
  console.error('Database initialization failed:', err);
  db.close();
  process.exit(1);
});
