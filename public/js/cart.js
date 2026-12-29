/**
 * Shopping Cart Page - Load cart items, update quantities, remove items, proceed to checkout.
 */

const cartEmpty = document.getElementById('cart-empty');
const cartContent = document.getElementById('cart-content');
const cartItemsEl = document.getElementById('cart-items');
const cartSubtotal = document.getElementById('cart-subtotal');
const cartTotal = document.getElementById('cart-total');
const cartCheckoutBtnWrapper = document.getElementById('cart-checkout-btn-wrapper');

let cartItems = []; // { productId, sizeId, quantity }
let productsCache = {}; // id -> product
let sizesCache = {}; // id -> { name }

async function initCart() {
  const rawCart = cartLoad();
  cartItems = rawCart;

  if (cartItems.length === 0) {
    cartEmpty.style.display = 'block';
    cartContent.style.display = 'none';
    return;
  }

  cartEmpty.style.display = 'none';
  cartContent.style.display = 'block';

  await loadCartDetails();
  renderCart();
  setupEventListeners();
}

async function loadCartDetails() {
  // Load product and size info for each cart item
  const productIds = [...new Set(cartItems.map((i) => i.productId))];
  const sizeIds = [...new Set(cartItems.map((i) => i.sizeId))];

  for (const pid of productIds) {
    try {
      const product = await apiFetch(`/products/${getProductSlugById(pid)}`);
      // Fallback: we need to fetch by id, but API only supports slug. Let's load all products.
    } catch (e) {
      // ignore
    }
  }

  // Simpler: fetch all products once and index by id
  try {
    const allProducts = await apiFetch('/products?limit=100');
    allProducts.forEach((p) => {
      productsCache[p.id] = p;
    });
  } catch (e) {
    console.error('Failed to load products for cart:', e);
  }
}

function getProductSlugById(id) {
  // We'll populate productsCache via loadCartDetails, so this is just a fallback
  return null;
}

function renderCart() {
  cartItemsEl.innerHTML = '';
  let subtotal = 0;

  cartItems.forEach((item) => {
    const product = productsCache[item.productId];
    if (!product) {
      // Product not loaded yet; skip rendering or show placeholder
      return;
    }

    const sizeObj = (product.sizes || []).find((s) => s.id === item.sizeId);
    const sizeName = sizeObj ? sizeObj.name : 'Unknown';
    const sizeStock = sizeObj ? sizeObj.stock_quantity : 0;
    const price = parseFloat(product.price);
    const lineTotal = price * item.quantity;
    subtotal += lineTotal;

    const isSoldOut = sizeStock === 0;
    const itemEl = document.createElement('div');
    itemEl.className = 'cart-item';
    itemEl.innerHTML = `
      <div class="cart-item-image">
        ${getProductImageUrl(product)}
      </div>
      <div class="cart-item-details">
        <h4>${escapeHtml(product.name)}</h4>
        <p>Size: ${escapeHtml(sizeName)}</p>
        ${isSoldOut ? '<p class="cart-item-soldout">This size is sold out.</p>' : ''}
      </div>
      <div>
        <input type="number" class="cart-item-qty" value="${item.quantity}" min="1" max="${sizeStock}" data-pid="${item.productId}" data-sid="${item.sizeId}" ${isSoldOut ? 'disabled' : ''}>
      </div>
      <div class="cart-item-price">${formatMoney(lineTotal)}</div>
      <button class="cart-item-remove" data-pid="${item.productId}" data-sid="${item.sizeId}">Remove</button>
    `;
    cartItemsEl.appendChild(itemEl);
  });

  cartSubtotal.textContent = formatMoney(subtotal);
  cartTotal.textContent = formatMoney(subtotal);
  cartCheckoutBtnWrapper.style.display = cartItems.length > 0 ? 'block' : 'none';

  // Wire up qty and remove buttons after render
  wireCartControls();
}

function getProductImageUrl(product) {
  const primary =
    (product.images && product.images.find((img) => img.is_primary)) ||
    (product.images && product.images[0]);
  if (primary) {
    return `<img src="${escapeHtml(primary.image_url)}" alt="${escapeHtml(product.name)}" onerror="this.parentElement.innerHTML='IMG'">`;
  }
  return '<div style="color:#999">IMG</div>';
}

function wireCartControls() {
  // Quantity changes
  document.querySelectorAll('.cart-item-qty').forEach((input) => {
    input.addEventListener('change', async (e) => {
      const pid = parseInt(e.target.dataset.pid);
      const sid = parseInt(e.target.dataset.sid);
      const qty = parseInt(e.target.value) || 1;
      cartUpdateItem(pid, sid, qty);
      cartItems = cartLoad();
      renderCart();
    });
  });

  // Remove
  document.querySelectorAll('.cart-item-remove').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const pid = parseInt(e.target.dataset.pid);
      const sid = parseInt(e.target.dataset.sid);
      cartRemoveItem(pid, sid);
      cartItems = cartLoad();
      if (cartItems.length === 0) {
        cartEmpty.style.display = 'block';
        cartContent.style.display = 'none';
      } else {
        renderCart();
      }
    });
  });
}

function setupEventListeners() {
  window.addEventListener('cartUpdated', () => {
    cartItems = cartLoad();
    if (cartItems.length === 0) {
      cartEmpty.style.display = 'block';
      cartContent.style.display = 'none';
    } else {
      renderCart();
    }
  });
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

initCart();
