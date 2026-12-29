/**
 * Product Detail Page - Gallery, size selection, add to cart with stock validation.
 */

const productLoading = document.getElementById('product-loading');
const productContent = document.getElementById('product-content');
const productNotFound = document.getElementById('product-not-found');

const mainImage = document.getElementById('main-image');
const thumbList = document.getElementById('thumb-list');
const productCategory = document.getElementById('product-category');
const productTitle = document.getElementById('product-title');
const productPrice = document.getElementById('product-price');
const productDescription = document.getElementById('product-description');
const stockStatus = document.getElementById('stock-status');
const sizeOptions = document.getElementById('size-options');
const productQuantity = document.getElementById('product-quantity');
const addToCartForm = document.getElementById('add-to-cart-form');
const addToCartBtn = document.getElementById('add-to-cart-btn');
const addToCartMessage = document.getElementById('add-to-cart-message');

let currentProduct = null;
let selectedSizeId = null;
let selectedSizeName = '';
let selectedSizeStock = 0;

// --- Initialize ---

async function initProduct() {
  const params = new URLSearchParams(window.location.search);
  const slug = params.get('slug');

  if (!slug) {
    showNotFound();
    return;
  }

  try {
    currentProduct = await fetchProduct(slug);
    renderProduct();
  } catch (err) {
    console.error(err);
    showNotFound();
  }
}

function showNotFound() {
  productLoading.style.display = 'none';
  productContent.style.display = 'none';
  productNotFound.style.display = 'block';
}

function renderProduct() {
  if (!currentProduct) return;

  productLoading.style.display = 'none';
  productNotFound.style.display = 'none';
  productContent.style.display = 'block';

  // Meta
  productCategory.textContent = currentProduct.category_name || 'Collection';
  productTitle.textContent = currentProduct.name;
  productPrice.textContent = formatMoney(parseFloat(currentProduct.price));
  productDescription.textContent = currentProduct.description || 'No description available.';

  // Main image
  const primaryImage =
    (currentProduct.images && currentProduct.images.find((img) => img.is_primary)) ||
    (currentProduct.images && currentProduct.images[0]) ||
    null;
  mainImage.innerHTML = '';
  if (primaryImage) {
    const img = document.createElement('img');
    img.src = primaryImage.image_url;
    img.alt = primaryImage.alt_text || currentProduct.name;
    setupImageFallback(img);
    mainImage.appendChild(img);
  }

  // Thumbnails
  thumbList.innerHTML = '';
  (currentProduct.images || []).forEach((img, index) => {
    const thumb = document.createElement('img');
    thumb.src = img.image_url;
    thumb.alt = img.alt_text || currentProduct.name;
    thumb.className = index === 0 ? 'active' : '';
    setupImageFallback(thumb);
    thumb.addEventListener('click', () => {
      // Swap main image
      const imgs = mainImage.querySelectorAll('img');
      if (imgs.length) imgs[0].src = img.image_url;
      thumbList.querySelectorAll('img').forEach((t) => (t.className = ''));
      thumb.className = 'active';
    });
  });

  // Stock status
  const totalStock = parseInt(currentProduct.total_stock || 0);
  const isFullySoldOut = totalStock === 0;
  if (isFullySoldOut) {
    stockStatus.className = 'stock-status sold-out';
    stockStatus.textContent = 'This product is currently sold out in all sizes.';
  } else {
    stockStatus.className = 'stock-status in-stock';
    stockStatus.textContent = `Total stock available: ${totalStock} unit${totalStock !== 1 ? 's' : ''} across all sizes.`;
  }

  // Size options
  sizeOptions.innerHTML = '';
  (currentProduct.sizes || []).forEach((size) => {
    const available = size.stock_quantity > 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `size-btn ${available ? '' : 'sold-out'}${selectedSizeId === size.id ? ' selected' : ''}`;
    btn.textContent = size.name;
    if (!available) btn.textContent += ' \u00d7';
    btn.disabled = !available;
    btn.addEventListener('click', () => {
      if (available) {
        selectSize(size.id, size.name, size.stock_quantity);
      }
    });
    sizeOptions.appendChild(btn);
  });

  // Default: auto-select first available size
  const firstAvailable = (currentProduct.sizes || []).find((s) => s.stock_quantity > 0);
  if (firstAvailable) {
    selectSize(firstAvailable.id, firstAvailable.name, firstAvailable.stock_quantity);
  }

  updateQuantityMax();

  // Form submit
  addToCartForm.onsubmit = async (e) => {
    e.preventDefault();
    await handleAddToCart();
  };
}

function selectSize(sizeId, sizeName, stock) {
  selectedSizeId = sizeId;
  selectedSizeName = sizeName;
  selectedSizeStock = stock;

  // Update UI
  Array.from(sizeOptions.children).forEach((btn) => {
    const isSelected = btn.textContent.trim().replace(' \u00d7', '') === sizeName;
    btn.classList.toggle('selected', isSelected);
  });

  productQuantity.max = stock;
  if (parseInt(productQuantity.value) > stock) {
    productQuantity.value = stock;
  }

  // Update stock status text
  if (stock === 0) {
    stockStatus.className = 'stock-status sold-out';
    stockStatus.textContent = `Size ${sizeName} is sold out.`;
  } else {
    stockStatus.className = 'stock-status in-stock';
    stockStatus.textContent = `Size ${sizeName}: ${stock} unit${stock !== 1 ? 's' : ''} available.`;
  }

  addToCartMessage.style.display = 'none';
}

function updateQuantityMax() {
  if (selectedSizeStock > 0) {
    productQuantity.max = selectedSizeStock;
    productQuantity.disabled = false;
    addToCartBtn.disabled = false;
  } else {
    productQuantity.disabled = true;
    addToCartBtn.disabled = true;
  }
}

// --- Add to Cart ---

async function handleAddToCart() {
  if (!selectedSizeId) {
    showMessage('Please select a size.', 'error');
    return;
  }
  if (selectedSizeStock === 0) {
    showMessage('This size is sold out.', 'error');
    return;
  }

  const quantity = parseInt(productQuantity.value) || 1;
  if (quantity > selectedSizeStock) {
    showMessage(`Only ${selectedSizeStock} unit(s) available in this size.`, 'error');
    return;
  }

  addToCartBtn.disabled = true;
  addToCartBtn.textContent = 'Adding...';

  try {
    // Optimistic add to local cart
    cartAdd(currentProduct.id, selectedSizeId, quantity);
    showMessage(`Added ${quantity} x ${selectedSizeName} to cart.`, 'success');
    addToCartBtn.textContent = 'Added to Cart';
    setTimeout(() => {
      addToCartBtn.disabled = false;
      addToCartBtn.textContent = 'Add to Cart';
    }, 1500);
  } catch (err) {
    console.error(err);
    showMessage('Failed to add to cart.', 'error');
    addToCartBtn.disabled = false;
    addToCartBtn.textContent = 'Add to Cart';
  }
}

function showMessage(text, type) {
  addToCartMessage.textContent = text;
  addToCartMessage.className = `add-to-cart-message ${type}`;
  addToCartMessage.style.display = 'block';
}

// Start
initProduct();
