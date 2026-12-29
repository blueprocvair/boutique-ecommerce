/**
 * Catalog Page - Product listing with filtering, search, sorting, pagination.
 */

let allCategories = [];
let currentFilters = {
  category: '',
  search: '',
  minPrice: '',
  maxPrice: '',
  size: '',
  sort: 'created_at_desc',
  limit: 20,
  offset: 0,
};

const productGrid = document.getElementById('product-grid');
const resultsCount = document.getElementById('results-count');
const noResults = document.getElementById('no-results');
const pagination = document.getElementById('pagination');
const categoryFilterList = document.getElementById('category-filter-list');
const sizeFilterList = document.getElementById('size-filter-list');
const minPriceInput = document.getElementById('filter-min-price');
const maxPriceInput = document.getElementById('filter-max-price');
const sortSelect = document.getElementById('sort');
const applyFiltersBtn = document.getElementById('apply-filters');
const clearFiltersBtn = document.getElementById('clear-filters');

// --- Sizes for filter (hardcoded common sizes, also fetched from product data) ---
const allSizes = ['S', 'M', 'L', 'XL'];

// --- Initialize ---

async function initCatalog() {
  await loadCategories();
  renderCategoryFilters();
  renderSizeFilters();
  loadProducts();
  setupEventListeners();
}

async function loadCategories() {
  allCategories = await fetchCategories();
}

// --- Render Filters ---

function renderCategoryFilters() {
  categoryFilterList.innerHTML = allCategories
    .map(
      (cat) => `
      <label>
        <input type="checkbox" name="category" value="${cat.slug}">
        ${escapeHtml(cat.name)}
      </label>
    `
    )
    .join('');
}

function renderSizeFilters() {
  sizeFilterList.innerHTML = allSizes
    .map(
      (size) => `
      <label>
        <input type="checkbox" name="size" value="${size}">
        ${escapeHtml(size)}
      </label>
    `
    )
    .join('');
}

// --- Event Listeners ---

function setupEventListeners() {
  // Checkbox filters
  categoryFilterList.addEventListener('change', handleFilterChange);
  sizeFilterList.addEventListener('change', handleFilterChange);

  // Price inputs
  minPriceInput.addEventListener('input', (e) => {
    currentFilters.minPrice = e.target.value;
  });
  maxPriceInput.addEventListener('input', (e) => {
    currentFilters.maxPrice = e.target.value;
  });

  // Sort
  sortSelect.addEventListener('change', (e) => {
    currentFilters.sort = e.target.value;
    currentFilters.offset = 0;
    loadProducts();
  });

  // Apply filters
  applyFiltersBtn.addEventListener('click', () => {
    currentFilters.offset = 0;
    loadProducts();
  });

  // Clear filters
  clearFiltersBtn.addEventListener('click', () => {
    currentFilters = {
      category: '',
      search: '',
      minPrice: '',
      maxPrice: '',
      size: '',
      sort: 'created_at_desc',
      limit: 20,
      offset: 0,
    };
    sortSelect.value = 'created_at_desc';
    minPriceInput.value = '';
    maxPriceInput.value = '';
    document.querySelectorAll('#category-filter-list input').forEach((cb) => (cb.checked = false));
    document.querySelectorAll('#size-filter-list input').forEach((cb) => (cb.checked = false));
    loadProducts();
  });

  // Search from URL param (if coming from search)
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('search')) {
    currentFilters.search = urlParams.get('search');
    loadProducts();
  }
}

function handleFilterChange() {
  const catChecked = Array.from(
    categoryFilterList.querySelectorAll('input:checked')
  ).map((cb) => cb.value);
  const sizeChecked = Array.from(
    sizeFilterList.querySelectorAll('input:checked')
  ).map((cb) => cb.value);

  currentFilters.category = catChecked[0] || '';
  currentFilters.size = sizeChecked[0] || '';
  currentFilters.offset = 0;
  loadProducts();
}

// --- Load & Render Products ---

async function loadProducts() {
  productGrid.innerHTML = '';
  noResults.style.display = 'none';

  try {
    const sortMap = {
      created_at_desc: { sort: 'created_at', order: 'DESC' },
      name_asc: { sort: 'name', order: 'ASC' },
      price_asc: { sort: 'price', order: 'ASC' },
      price_desc: { sort: 'price', order: 'DESC' },
    };
    const sort = sortMap[currentFilters.sort] || sortMap.created_at_desc;

    const products = await fetchProducts({
      category: currentFilters.category || undefined,
      search: currentFilters.search || undefined,
      minPrice: currentFilters.minPrice || undefined,
      maxPrice: currentFilters.maxPrice || undefined,
      size: currentFilters.size || undefined,
      sort: sort.sort,
      order: sort.order,
      limit: currentFilters.limit,
      offset: currentFilters.offset,
    });

    resultsCount.textContent = `${products.length} product${products.length !== 1 ? 's' : ''}`;

    if (products.length === 0) {
      noResults.style.display = 'block';
      pagination.innerHTML = '';
      return;
    }

    productGrid.innerHTML = products.map(renderProductCard).join('');
    setupImageFallbacks();
    renderPagination(products.length);
  } catch (err) {
    console.error(err);
    productGrid.innerHTML = `<p class="error">Failed to load products.</p>`;
  }
}

function renderProductCard(p) {
  const totalStock = parseInt(p.total_stock || 0);
  const isSoldOut = totalStock === 0;

  const sizesHtml = (p.sizes || [])
    .map(
      (s) => {
        const available = s.stock_quantity > 0;
        return `
          <span class="size-badge ${available ? '' : 'sold-out'}">
            ${escapeHtml(s.name)}${available ? '' : ' \u00d7'}
          </span>
        `;
    }
    )
    .join('');

  const primaryImage =
    (p.images && p.images.find((img) => img.is_primary)) ||
    (p.images && p.images[0]) ||
    null;
  const imageUrl = primaryImage ? primaryImage.image_url : '';

  return `
    <article class="product-card">
      <div class="product-card-image">
        ${imageUrl ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(p.name)}" loading="lazy">` : ''}
        ${isSoldOut ? '<span class="sold-out-badge">SOLD OUT</span>' : ''}
      </div>
      <div class="product-card-info">
        <div class="product-card-category">${escapeHtml(p.category_name || 'Collection')}</div>
        <h3 class="product-card-title">${escapeHtml(p.name)}</h3>
        <div class="product-card-price">${formatMoney(parseFloat(p.price))}</div>
        <div class="size-badges" style="margin-top:0.5rem; display:flex; flex-wrap:wrap; gap:0.4rem;">
          ${sizesHtml}
        </div>
        <a href="/product.html?slug=${encodeURIComponent(p.slug)}" class="btn btn-primary btn-block" style="margin-top:0.75rem; ${isSoldOut ? 'opacity:0.6;pointer-events:none;' : ''}">
          ${isSoldOut ? 'Sold Out' : 'View Details'}
        </a>
      </div>
    </article>
  `;
}

function setupImageFallbacks() {
  document.querySelectorAll('.product-card-image img').forEach((img) => {
    setupImageFallback(img);
  });
}

function renderPagination(count) {
  // Simple pagination: show prev/next if more than limit
  const total = count; // API returns up to limit items
  const hasMore = count === currentFilters.limit;
  const hasPrev = currentFilters.offset > 0;

  let html = '';
  if (hasPrev) {
    html += `<button class="btn btn-outline" onclick="prevPage()">Prev</button>`;
  }
  if (hasMore) {
    html += `<button class="btn btn-outline" onclick="nextPage()">Next</button>`;
  }
  pagination.innerHTML = html;
}

window.prevPage = function () {
  currentFilters.offset = Math.max(0, currentFilters.offset - currentFilters.limit);
  loadProducts();
};

window.nextPage = function () {
  currentFilters.offset += currentFilters.limit;
  loadProducts();
};

function escapeHtml(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Start
initCatalog();
