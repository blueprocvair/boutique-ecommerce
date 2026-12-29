/**
 * Order Confirmation Page - Display order details after successful checkout.
 */

const confirmMessage = document.getElementById('confirm-message');
const confirmOrderNumber = document.getElementById('confirm-order-number');
const confirmOrderDate = document.getElementById('confirm-order-date');
const confirmTotal = document.getElementById('confirm-total');

async function initConfirm() {
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get('orderId');
  const total = params.get('total');

  if (total) {
    confirmTotal.textContent = total;
  }

  if (orderId) {
    try {
      const order = await apiFetch(`/orders/${orderId}`);
      confirmOrderNumber.textContent = `#${order.id}`;
      confirmOrderDate.textContent = new Date(order.created_at).toLocaleDateString();
      if (!total) {
        confirmTotal.textContent = formatMoney(parseFloat(order.total_amount));
      }
    } catch (err) {
      console.error('Failed to load order:', err);
    }
  }
}

function formatMoney(amount) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(amount);
}

initConfirm();
