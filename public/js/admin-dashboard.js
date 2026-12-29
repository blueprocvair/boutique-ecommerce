/**
 * Admin Dashboard - Stats and recent orders.
 */

const statEls = {
  totalProducts: document.getElementById('stat-total-products'),
  publishedProducts: document.getElementById('stat-published-products'),
  outOfStock: document.getElementById('stat-out-of-stock'),
  totalOrders: document.getElementById('stat-total-orders'),
  pendingOrders: document.getElementById('stat-pending-orders'),
  totalRevenue: document.getElementById('stat-total-revenue'),
};

const ordersContainer = document.getElementById('recent-orders-container');
const logoutBtn = document.getElementById('admin-logout-btn');

async function initDashboard() {
  const ok = await AdminAuth.requireAuth();
  if (!ok) return;

  logoutBtn.addEventListener('click', AdminAuth.logout);

  await loadStats();
  await loadRecentOrders();
}

async function loadStats() {
  try {
    const stats = await AdminAuth.apiFetch('/stats');
    statEls.totalProducts.textContent = stats.totalProducts || 0;
    statEls.publishedProducts.textContent = stats.publishedProducts || 0;
    statEls.outOfStock.textContent = stats.outOfStockProducts || 0;
    statEls.totalOrders.textContent = stats.totalOrders || 0;
    statEls.pendingOrders.textContent = stats.pendingOrders || 0;
    statEls.totalRevenue.textContent = formatMoney(stats.totalRevenue || 0);
  } catch (err) {
    console.error('Failed to load stats:', err);
  }
}

async function loadRecentOrders() {
  try {
    const orders = await AdminAuth.apiFetch('/orders?limit=5');
    ordersContainer.innerHTML = '';

    if (!orders || orders.length === 0) {
      ordersContainer.innerHTML = '<p style="padding:1rem;color:#666;">No orders yet.</p>';
      return;
    }

    const table = document.createElement('table');
    table.className = 'data-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Order #</th>
          <th>Customer</th>
          <th>Date</th>
          <th>Total</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${orders.map((o) => `
          <tr>
            <td>#${o.id}</td>
            <td>${escapeHtml(o.customer_name || 'Customer')}</td>
            <td>${formatDate(o.created_at)}</td>
            <td>${formatMoney(parseFloat(o.total_amount || 0))}</td>
            <td><span class="status-badge status-${o.status}">${escapeHtml(o.status)}</span></td>
          </tr>
        `).join('')}
      </tbody>
    `;
    ordersContainer.appendChild(table);
  } catch (err) {
    console.error('Failed to load recent orders:', err);
    ordersContainer.innerHTML = '<p style="padding:1rem;color:#a33232;">Failed to load orders.</p>';
  }
}

function formatMoney(amount) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(amount);
}

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleDateString();
}

function escapeHtml(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

initDashboard();
