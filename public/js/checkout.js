/**
 * Checkout Page - Order preview, delivery form, order submission.
 */

const checkoutForm = document.getElementById('checkout-form');
const orderItemsEl = document.getElementById('order-items');
const orderTotalEl = document.getElementById('order-total');
const checkoutMessage = document.getElementById('checkout-message');
const placeOrderBtn = document.getElementById('place-order-btn');

let cartItems = [];

async function initCheckout() {
  cartItems = cartLoad();

  if (cartItems.length === 0) {
    // Redirect to cart if empty
    window.location.href = '/cart.html';
    return;
  }

  await loadOrderPreview();
  renderOrderPreview();
}

async function loadOrderPreview() {
  // Load product details
  try {
    const allProducts = await apiFetch('/products?limit=100');
    allProducts.forEach((p) => {
      window.__productCache = window.__productCache || {};
      window.__productCache[p.id] = p;
    });
  } catch (e) {
    console.error('Failed to load products:', e);
  }
}

function renderOrderPreview() {
  orderItemsEl.innerHTML = '';
  let total = 0;

  cartItems.forEach((item) => {
    const product = window.__productCache && window.__productCache[item.productId];
    if (!product) return;

    const sizeObj = (product.sizes || []).find((s) => s.id === item.sizeId);
    const sizeName = sizeObj ? sizeObj.name : 'Unknown';
    const price = parseFloat(product.price);
    const lineTotal = price * item.quantity;
    total += lineTotal;

    const el = document.createElement('div');
    el.className = 'order-item';
    el.innerHTML = `
      <span class="order-item-name">${escapeHtml(product.name)} (Size ${escapeHtml(sizeName)})</span>
      <span class="order-item-qty">x${item.quantity}</span>
      <span class="order-item-price">${formatMoney(lineTotal)}</span>
    `;
    orderItemsEl.appendChild(el);
  });

  orderTotalEl.textContent = formatMoney(total);
}

function showMessage(text, type) {
  checkoutMessage.textContent = text;
  checkoutMessage.className = `${type}`;
  checkoutMessage.style.display = 'block';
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

function formatMoney(amount) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(amount);
}

// --- Form Submission ---

checkoutForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const name = document.getElementById('checkout-name').value.trim();
  const phone = document.getElementById('checkout-phone').value.trim();
  const wilaya = document.getElementById('checkout-wilaya').value.trim();
  const municipality = document.getElementById('checkout-municipality').value.trim();
  const address = document.getElementById('checkout-address').value.trim();

  if (!name || !phone || !wilaya || !municipality || !address) {
    showMessage('Please fill in all fields.', 'error');
    return;
  }

  placeOrderBtn.disabled = true;
  placeOrderBtn.textContent = 'Placing Order...';
  checkoutMessage.style.display = 'none';

  const items = cartItems.map((item) => ({
    productId: item.productId,
    sizeId: item.sizeId,
    quantity: item.quantity,
  }));

  try {
    const result = await apiFetch('/orders', {
      method: 'POST',
      body: JSON.stringify({ name, phone, wilaya, municipality, address, items }),
    });

    if (result.success) {
      // Clear cart and redirect to confirmation
      cartClear();
      window.location.href = `/confirm.html?orderId=${result.orderId}&total=${encodeURIComponent(formatMoney(result.totalAmount))}`;
    } else {
      showMessage(result.error || 'Failed to place order.', 'error');
      placeOrderBtn.disabled = false;
      placeOrderBtn.textContent = 'Place Order';
    }
  } catch (err) {
    console.error(err);
    showMessage(err.message || 'Failed to place order.', 'error');
    placeOrderBtn.disabled = false;
    placeOrderBtn.textContent = 'Place Order';
  }
});

initCheckout();
