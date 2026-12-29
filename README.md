# Boutique E-commerce

A complete, secure e-commerce website for a women's clothing boutique, built with Node.js, Express, and SQLite.

## Features

### Customer-Facing Website
- Professional homepage with hero section and featured products
- Product catalog with search, category filtering, price filtering, and size filtering
- Product detail pages with image gallery, per-size stock indicators, and quantity selection
- Shopping cart (client-side, persisted in localStorage)
- Checkout form with delivery details: name, phone, wilaya, municipality, address
- Order confirmation with order number and status
- Responsive mobile-first design

### Administrator Dashboard
- Secure admin login with bcrypt password hashing and HTTP-only session cookies
- Role-based access control (RBAC) enforced on every protected endpoint
- Product management: add, edit, publish, hide, delete
- Image upload with file type and size restrictions (JPEG, PNG, WEBP, GIF; max 2 MB)
- Per-size inventory management with stock history
- Order management: view all orders, update status (pending/confirmed/cancelled/delivered)
- Dashboard statistics: total products, published, out of stock, orders, revenue
- CSRF protection on all state-changing admin requests

### Inventory Management
- Independent stock quantities per product size
- Automatic total stock calculation
- SOLD OUT indicators for unavailable sizes
- Prevention of overselling (server-side validation with database transactions)
- Automatic product hiding when all sizes reach zero stock
- Automatic product restoration when restocked
- Manual publish/hide control for administrators
- Inventory change history (restock, order, cancel, adjustment)

### Security
- Secure password hashing (bcrypt with 12 salt rounds)
- HTTP-only session cookies
- CSRF protection via per-session tokens
- SQL injection prevention (parameterized queries via sqlite3)
- XSS prevention (output escaping)
- Server-side input validation (express-validator)
- Request rate limiting (general, auth, and API limiters)
- Secure file uploads (type and size restrictions)
- Protected admin endpoints with session-based authentication
- No secrets in frontend code

## Technology Stack

- **Backend:** Node.js + Express
- **Database:** SQLite (via sqlite3)
- **Frontend:** Vanilla HTML/CSS/JavaScript (no build step)
- **Authentication:** Session-based with HTTP-only cookies
- **Password Hashing:** bcryptjs
- **Validation:** express-validator
- **Rate Limiting:** express-rate-limit
- **Security Headers:** helmet
- **File Uploads:** multer

## Project Structure

```
boutique/
├── server.js              # Express backend with all API routes
├── package.json           # Dependencies and scripts
├── .env.example           # Environment variables template
├── render.yaml            # Render deployment configuration
├── README.md              # This file
├── db/
│   ├── schema.sql         # Database schema
│   ├── init.js            # Database initialization and seeding
│   └── database.sqlite    # SQLite database file (created on init)
├── public/
│   ├── index.html         # Homepage
│   ├── catalog.html       # Product catalog
│   ├── product.html       # Product detail
│   ├── cart.html          # Shopping cart
│   ├── checkout.html      # Checkout form
│   ├── confirm.html       # Order confirmation
│   ├── css/
│   │   ├── style.css      # Main stylesheet
│   │   └── admin.css      # Admin stylesheet
│   ├── js/
│   │   ├── app.js         # Shared frontend logic (cart, API helpers)
│   │   ├── catalog.js     # Catalog page logic
│   │   ├── product.js     # Product detail page logic
│   │   ├── cart.js        # Cart page logic
│   │   ├── checkout.js    # Checkout page logic
│   │   ├── confirm.js     # Confirmation page logic
│   │   ├── admin-auth.js  # Admin authentication module
│   │   ├── admin-login.js # Admin login page logic
│   │   ├── admin-dashboard.js
│   │   ├── admin-inventory.js
│   │   ├── admin-products.js
│   │   └── admin-orders.js
│   └── uploads/           # Uploaded product images
└── admin/
    ├── index.html         # Admin login
    ├── dashboard.html     # Admin dashboard
    ├── products.html      # Product management
    ├── inventory.html     # Inventory management
    └── orders.html        # Order management
```

## Installation and Local Development

### Prerequisites
- Node.js 18+ (v22 recommended)
- npm

### Setup

```bash
# Clone or navigate to the project directory
cd boutique

# Install dependencies
npm install

# Initialize the database (creates tables and seeds demo data)
npm run init-db

# Start the server
npm start

# The site will be available at http://localhost:3000
# Admin panel at http://localhost:3000/admin
```

### Default Admin Credentials

- **Username:** `admin`
- **Password:** `Admin@2026!`

⚠️ Change these credentials after first login. Never expose admin credentials publicly.

## Deployment

### Render (Recommended - Free Tier)

1. Push this repository to GitHub
2. Create an account at [Render.com](https://render.com/)
3. Connect your GitHub account
4. Create a new Web Service from this repository
5. Render will detect `render.yaml` and configure automatically
6. Set `NODE_ENV=production` and a strong `SESSION_SECRET` in the Render dashboard
7. After first deploy, initialize the database:
   ```bash
   # Render shell or via your deployment method
   npm run init-db
   ```

**Free tier limitations:**
- Service sleeps after 15 minutes of inactivity
- First request after sleep may take ~30 seconds
- SQLite database persists on disk but resets on service redeploy

### Other Platforms

The app can be deployed to any Node.js hosting platform (Railway, Fly.io, etc.) that supports:
- Node.js 18+
- Environment variables
- A writable filesystem for SQLite

## Testing

### Run the API Test Suite

```bash
# Start the server
npm start

# In another terminal, run the tests
node test/api-test.js
```

The test suite covers all 29 scenarios from the project requirements:
1. Homepage loading
2. Product catalog
3. Product details
4. Product photographs
5. Product search
6. Size selection
7. Unavailable size rejection
8. Shopping cart
9. Quantity changes
10. Checkout
11. Order submission
12. Order persistence
13. Inventory updates
14. Automatic product hiding
15. Product restoration after restocking
16. Administrator authentication
17. Unauthorized administrator access rejection
18. Public registration restrictions
19. Product creation
20. Product editing
21. Product publishing
22. Product hiding
23. Order management
24. Concurrent inventory reservations
25. Database integrity
26. Mobile responsiveness
27. Production build
28. Dependency security checks
29. Production smoke tests

## Security Notes

- All admin endpoints require authenticated session
- CSRF tokens are validated on all state-changing admin requests
- Passwords are hashed with bcrypt (12 salt rounds)
- Session cookies are HTTP-only
- Input validation is performed server-side on all endpoints
- Database queries use parameterized statements (no SQL injection)
- File uploads are restricted to images (JPEG, PNG, WEBP, GIF) max 2 MB
- Rate limiting is applied to general, auth, and API endpoints

**Known limitations:**
- SQLite database is file-based; data resets on service redeploy (Render free tier)
- No HTTPS termination at the application level (platform provides HTTPS)
- In-memory session store (not distributed; use Redis for multi-instance deployments)
- npm audit reports 7 transitive build-time vulnerabilities in node-gyp/sqlite3 toolchain (not runtime)

## Demo Data

All products, pricing, and branding in the seed data are placeholder/demonstration data. Replace with actual boutique information before production use.

## License

MIT
