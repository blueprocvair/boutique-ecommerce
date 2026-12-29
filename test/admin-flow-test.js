/**
 * End-to-end admin flow test.
 * Verifies: setup, login, protected routes, product CRUD, inventory, orders.
 * Usage: node test/admin-flow-test.js (server must be running on localhost:3000)
 */
const http = require('http');

const BASE_URL = 'http://localhost:3000';
let adminCookie = '';
let csrfToken = '';
let testProductId = '';

function request(method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
        ...(adminCookie ? { Cookie: adminCookie } : {}),
        ...(csrfToken && (method === 'POST' || method === 'PUT' || method === 'DELETE')
          ? { 'X-CSRF-Token': csrfToken }
          : {}),
      },
    };
    if (body) opts.headers['Content-Length'] = Buffer.byteLength(JSON.stringify(body));
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        // Capture cookies from Set-Cookie headers
        const setCookie = res.headers['set-cookie'];
        if (setCookie && Array.isArray(setCookie)) {
          const cookies = [];
          setCookie.forEach((c) => {
            const kv = c.split(';')[0];
            const eq = kv.indexOf('=');
            if (eq > 0) {
              const name = kv.substring(0, eq);
              const value = kv.substring(eq + 1);
              if (name === 'admin_session' || name === 'csrftoken') {
                cookies.push(`${name}=${value}`);
              }
              if (name === 'csrftoken') {
                csrfToken = value;
              }
            }
          });
          if (cookies.length > 0) {
            adminCookie = cookies.join('; ');
          }
        }
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); } catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`  PASS: ${name}`);
  } catch (err) {
    console.log(`  FAIL: ${name} - ${err.message}`);
  }
}

async function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

async function resetAdmins() {
  const sqlite3 = require('sqlite3').verbose();
  const path = require('path');
  const dbPath = path.join(__dirname, '..', 'db', 'database.sqlite');
  const db = new sqlite3.Database(dbPath);
  await new Promise((resolve, reject) => {
    db.run('DELETE FROM admins', (err) => {
      db.close();
      if (err) reject(err); else resolve();
    });
  });
}

async function main() {
  const adminUser = 'auditadmin';
  const adminPass = 'AuditAdmin@2026!';
  const adminEmail = 'audit@boutique.local';

  console.log('\n=== Admin Flow End-to-End Test ===\n');

  // 0. Reset admins so setup is available
  await resetAdmins();
  console.log('  Reset admins table for clean test.\n');

  // 1. Setup - create first admin
  await test('1. Admin setup creates first administrator', async () => {
    const res = await request('POST', '/api/admin/setup', {
      username: adminUser,
      email: adminEmail,
      password: adminPass,
    });
    assert(res.status === 201, 'Setup should return 201, got ' + res.status);
    assert(res.body.success === true, 'Setup should succeed');
    assert(res.body.admin.username === adminUser, 'Admin username should match');
  });

  // 2. Setup again - should be disabled
  await test('2. Admin setup is disabled after first admin exists', async () => {
    const res = await request('POST', '/api/admin/setup', {
      username: 'other',
      email: 'other@test.local',
      password: 'Test@1234!',
    });
    assert(res.status === 403, 'Setup should return 403, got ' + res.status);
    assert(res.body.error === 'Admin setup already completed.', 'Should say already completed');
  });

  // 3. Login
  await test('3. Admin login succeeds', async () => {
    const res = await request('POST', '/api/auth/login', {
      username: adminUser,
      password: adminPass,
    });
    assert(res.status === 200, 'Login should return 200, got ' + res.status);
    assert(res.body.success === true, 'Login should succeed');
    assert(adminCookie.includes('admin_session='), 'Session cookie should be set');
    assert(adminCookie.includes('csrftoken='), 'CSRF cookie should be set');
  });

  // 4. Auth me
  await test('4. /api/auth/me returns authenticated admin', async () => {
    const res = await request('GET', '/api/auth/me');
    assert(res.status === 200, 'Auth me should return 200, got ' + res.status);
    assert(res.body.admin.username === adminUser, 'Admin should be authenticated');
  });

  // 5. Protected routes reject without auth
  await test('5. /api/admin/stats rejects without auth', async () => {
    const oldCookie = adminCookie;
    adminCookie = '';
    const res = await request('GET', '/api/admin/stats');
    assert(res.status === 401, 'Stats should return 401 without auth, got ' + res.status);
    adminCookie = oldCookie;
  });

  await test('6. /api/admin/products rejects without auth', async () => {
    const oldCookie = adminCookie;
    adminCookie = '';
    const res = await request('GET', '/api/admin/products');
    assert(res.status === 401, 'Products should return 401 without auth, got ' + res.status);
    adminCookie = oldCookie;
  });

  await test('7. /api/admin/inventory rejects without auth', async () => {
    const oldCookie = adminCookie;
    adminCookie = '';
    const res = await request('GET', '/api/admin/inventory');
    assert(res.status === 401, 'Inventory should return 401 without auth, got ' + res.status);
    adminCookie = oldCookie;
  });

  await test('8. /api/admin/orders rejects without auth', async () => {
    const oldCookie = adminCookie;
    adminCookie = '';
    const res = await request('GET', '/api/admin/orders');
    assert(res.status === 401, 'Orders should return 401 without auth, got ' + res.status);
    adminCookie = oldCookie;
  });

  // 9. Stats with auth
  await test('9. /api/admin/stats works with auth', async () => {
    const res = await request('GET', '/api/admin/stats');
    assert(res.status === 200, 'Stats should return 200 with auth, got ' + res.status);
    assert(typeof res.body.totalProducts === 'number', 'Should have totalProducts');
  });

  // 10. Products list
  await test('10. /api/admin/products lists products', async () => {
    const res = await request('GET', '/api/admin/products');
    assert(res.status === 200, 'Products should return 200, got ' + res.status);
    assert(Array.isArray(res.body), 'Should return array');
    assert(res.body.length > 0, 'Should have demo products');
  });

  // 11. Product creation
  await test('11. Product creation works', async () => {
    const res = await request('POST', '/api/admin/products', {
      name: 'Audit Test Dress',
      slug: 'audit-test-dress',
      category_id: 1,
      description: 'A dress for audit testing',
      price: 89.99,
      is_published: true,
    });
    assert(res.status === 201, 'Product creation should return 201, got ' + res.status);
    assert(res.body.success === true, 'Product should be created');
    testProductId = res.body.productId;
  });

  // 12. Product editing
  await test('12. Product editing works', async () => {
    const res = await request('PUT', `/api/admin/products/${testProductId}`, {
      name: 'Updated Audit Dress',
      price: 99.99,
    });
    assert(res.status === 200, 'Product edit should return 200, got ' + res.status);
    assert(res.body.success === true, 'Product should be updated');
  });

  // 13. Product publishing/hiding
  await test('13. Product publishing works', async () => {
    const res = await request('PUT', `/api/admin/products/${testProductId}`, {
      is_published: true,
    });
    assert(res.status === 200, 'Publish should return 200, got ' + res.status);
  });

  await test('14. Product hiding works', async () => {
    const res = await request('PUT', `/api/admin/products/${testProductId}`, {
      is_hidden: true,
    });
    assert(res.status === 200, 'Hide should return 200, got ' + res.status);
  });

  // 15. Inventory
  await test('15. /api/admin/inventory lists stock', async () => {
    const res = await request('GET', '/api/admin/inventory');
    assert(res.status === 200, 'Inventory should return 200, got ' + res.status);
    assert(Array.isArray(res.body), 'Should return array');
  });

  // 16. Inventory update
  await test('16. Inventory update works', async () => {
    const res = await request('POST', '/api/admin/inventory/update', {
      productId: 1,
      sizeId: 1,
      stockQuantity: 50,
      reason: 'Audit restock',
    });
    assert(res.status === 200, 'Inventory update should return 200, got ' + res.status);
    assert(res.body.success === true, 'Stock update should succeed');
  });

  // 17. Orders
  await test('17. /api/admin/orders lists orders', async () => {
    const res = await request('GET', '/api/admin/orders');
    assert(res.status === 200, 'Orders should return 200, got ' + res.status);
    assert(Array.isArray(res.body), 'Should return array');
  });

  // 18. CSRF protection - state-changing without CSRF token
  await test('18. CSRF protection rejects state-changing without token', async () => {
    const oldCsrf = csrfToken;
    csrfToken = '';
    const res = await request('POST', '/api/admin/inventory/update', {
      productId: 1,
      sizeId: 1,
      stockQuantity: 50,
      reason: 'CSRF test',
    });
    assert(res.status === 403, 'CSRF should return 403, got ' + res.status);
    csrfToken = oldCsrf;
  });

  // 19. Logout
  await test('19. Admin logout works', async () => {
    const res = await request('POST', '/api/auth/logout');
    assert(res.status === 200, 'Logout should return 200, got ' + res.status);
    assert(res.body.success === true, 'Logout should succeed');
  });

  // 20. Access after logout
  await test('20. Protected routes reject after logout', async () => {
    const res = await request('GET', '/api/auth/me');
    assert(res.status === 401, 'Auth me should return 401 after logout, got ' + res.status);
  });

  console.log('\n=== Admin Flow Test Complete ===\n');
}

main().catch((err) => {
  console.error('Test suite error:', err);
  process.exit(1);
});
