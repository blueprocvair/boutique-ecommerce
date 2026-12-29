/**
 * Boutique E-commerce - Shared Frontend Logic
 * Cart management, API helpers, header updates, demo image handling.
 */

const API_BASE = '/api';

// --- Cart (client-side, persisted in localStorage) ---

const CART_KEY = 'boutique_cart';

function cartLoad() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function cartSave(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  cartUpdateBadge(cart);
  cartDispatchUpdate();
}

function cartAdd(productId, sizeId, quantity = 1) {
  const cart = cartLoad();
  const existing = cart.find(
    (item) => item.productId === productId && item.sizeId === sizeId
  );
  if (existing) {
    existing.quantity += quantity;
  } else {
    cart.push({ productId, sizeId, quantity });
  }
  cartSave(cart);
  return cart;
}

function cartUpdateItem(productId, sizeId, quantity) {
  const cart = cartLoad();
  const item = cart.find(
    (i) => i.productId === productId && i.sizeId === sizeId
  );
  if (item) {
    if (quantity <= 0) {
      cartRemoveItem(productId, sizeId);
    } else {
      item.quantity = quantity;
      cartSave(cart);
    }
  }
  return cartLoad();
}

function cartRemoveItem(productId, sizeId) {
  const cart = cartLoad().filter(
    (i) => !(i.productId === productId && i.sizeId === sizeId)
  );
  cartSave(cart);
  return cart;
}

function cartClear() {
  localStorage.removeItem(CART_KEY);
  cartUpdateBadge([]);
  cartDispatchUpdate();
}

function cartUpdateBadge(cart) {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const badges = document.querySelectorAll('#cart-count');
  badges.forEach((b) => {
    b.textContent = count;
  });
}

function cartDispatchUpdate() {
  window.dispatchEvent(new CustomEvent('cartUpdated'));
}

// Initialize cart badge on load
cartUpdateBadge(cartLoad());

// --- API Helpers ---

async function apiFetch(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = body.error || message;
    } catch (e) {
      // ignore
    }
    throw new Error(message);
  }
  if (res.status === 204) return null;
  return res.json();
}

// --- Fetch categories ---

async function fetchCategories() {
  try {
    return await apiFetch('/categories');
  } catch (err) {
    console.error('Failed to fetch categories:', err);
    return [];
  }
}

// --- Fetch products ---

async function fetchProducts(params = {}) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '' && value !== null) {
      qs.append(key, value);
    }
  }
  return await apiFetch(`/products?${qs.toString()}`);
}

// --- Fetch single product ---

async function fetchProduct(slug) {
  return await apiFetch(`/products/${slug}`);
}

// --- Demo image helper: show a colored placeholder when image fails ---

function setupImageFallback(imgEl) {
  imgEl.addEventListener('error', function () {
    const color = ['#e8e8e8', '#f0f0f0', '#e8f0e8', '#f0e8e8', '#e8e8f0'][
      Math.floor(Math.random() * 5)
    ];
    this.style.backgroundColor = color;
    this.style.display = 'flex';
    this.style.alignItems = 'center';
    this.style.justifyContent = 'center';
    this.textContent = 'Image';
    this.style.color = '#999';
    this.style.fontSize = '0.9rem';
  });
}

// --- Format currency ---

function formatMoney(amount) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(amount);
}
