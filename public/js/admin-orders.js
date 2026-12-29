/**
 * Admin Orders - List orders and update status.
 */

const tableBody = document.getElementById('orders-table-body');
const messageEl = document.getElementById('orders-message');
const statusFilter = document.getElementById('order-status-filter');
const logoutBtn = document.getElementById('admin-logout-btn');

async function initOrders() {
  const ok = await AdminAuth.requireAuth();
  if (!ok) return;

  logoutBtn.addEventListener('click', AdminAuth.logout);
  statusFilter.addEventListener('change', loadOrders);

  await loadOrders();
}

async function loadOrders() {
  try {
    const status = statusFilter.value;
    const url = status ? '/orders?status=' + encodeURIComponent(status) : '/orders';
    const orders = await AdminAuth.apiFetch(url);
    renderOrdersTable(orders);
  } catch (err) {
    console.error('Failed to load orders:', err);
    tableBody.innerHTML = `<tr><td colspan="6" style="color:#a33232;padding:1rem;">Failed to load orders.</td></tr>`;
  }
}

function renderOrdersTable(orders) {
  tableBody.innerHTML = '';

  if (!orders || orders.length === 0) {
    tableBody.innerHTML = '<tr><td colspan="6" style="padding:1rem;color:#666;">No orders.</td></tr>';
    return;
  }

  orders.forEach((o) => {
    const date = new Date(o.created_at).toLocaleDateString();
    const statusClass = 'status-' + (o.status || 'pending');
    tableBody.innerHTML += `
      <tr>
        <td>#${o.id}</td>
        <td>${escapeHtml(o.customer_name || 'Customer')}</td>
        <td>${date}</td>
        <td>${formatMoney(parseFloat(o.total_amount || 0))}</td>
        <td><span class="status-badge ${statusClass}">${escapeHtml(o.status || 'pending')}</span></td>
        <td>
          <select class="status-select" data-order-id="${o.id}" value="${o.status || 'pending'}">
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="cancelled">Cancelled</option>
            <option value="delivered">Delivered</option>
          </select>
        </td>
      </tr>
    `;
  });

  // Wire up status change handlers
  document.querySelectorAll('.status-select').forEach((select) => {
    select.addEventListener('change', function () {
      const orderId = this.dataset.orderId;
      const newStatus = this.value;
      updateOrderStatus(orderId, newStatus);
    });
  });
}

async function updateOrderStatus(orderId, newStatus) {
  try {
    await AdminAuth.apiFetch('/orders/' + orderId + '/status', {
      method: 'PUT',
      body: { status: newStatus },
    });
    showMessage('Order #' + orderId + ' updated to ' + newStatus + '.', 'success');
    loadOrders();
  } catch (err) {
    console.error(err);
    showMessage(err.message || 'Failed to update order status.', 'error');
    loadOrders(); // revert display
  }
}

function showMessage(text, type) {
  messageEl.textContent = text;
  messageEl.className = type;
  messageEl.style.display = 'block';
  setTimeout(() => { messageEl.style.display = 'none'; }, 4000);
}

function formatMoney(amount) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(amount);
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

initOrders();
