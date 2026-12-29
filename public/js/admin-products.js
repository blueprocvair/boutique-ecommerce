/**
 * Admin Products - List, add, edit, delete products.
 */

const tableBody = document.getElementById('products-table-body');
const messageEl = document.getElementById('products-message');
const logoutBtn = document.getElementById('admin-logout-btn');
const openAddBtn = document.getElementById('open-add-product-btn');

// Modal elements
const modal = document.getElementById('product-modal');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalClose = document.getElementById('modal-close');
const modalTitle = document.getElementById('modal-title');
const productForm = document.getElementById('product-form');
const productIdInput = document.getElementById('product-id');
const productNameInput = document.getElementById('product-name');
const productSlugInput = document.getElementById('product-slug');
const productCategorySelect = document.getElementById('product-category');
const productDescriptionInput = document.getElementById('product-description');
const productPriceInput = document.getElementById('product-price');
const productPublishedInput = document.getElementById('product-published');
const productHiddenInput = document.getElementById('product-hidden');
const modalCancelBtn = document.getElementById('modal-cancel');

let categories = [];
let editingProductId = null;

async function initProducts() {
  const ok = await AdminAuth.requireAuth();
  if (!ok) return;

  logoutBtn.addEventListener('click', AdminAuth.logout);
  openAddBtn.addEventListener('click', openAddModal);
  modalClose.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', closeModal);
  modalCancelBtn.addEventListener('click', closeModal);
  productForm.addEventListener('submit', handleProductSave);

  await loadCategories();
  await loadProducts();
}

async function loadCategories() {
  try {
    const res = await fetch('/api/categories', { credentials: 'include' });
    categories = await res.json();
    renderCategorySelect();
  } catch (err) {
    console.error('Failed to load categories:', err);
  }
}

function renderCategorySelect() {
  productCategorySelect.innerHTML = categories.map((c) =>
    `<option value="${c.id}">${escapeHtml(c.name)}</option>`
  ).join('');
}

async function loadProducts() {
  try {
    const products = await AdminAuth.apiFetch('/products');
    renderProductsTable(products);
  } catch (err) {
    console.error('Failed to load products:', err);
    tableBody.innerHTML = `<tr><td colspan="6" style="color:#a33232;padding:1rem;">Failed to load products.</td></tr>`;
  }
}

function renderProductsTable(products) {
  tableBody.innerHTML = '';

  if (!products || products.length === 0) {
    tableBody.innerHTML = '<tr><td colspan="6" style="padding:1rem;color:#666;">No products.</td></tr>';
    return;
  }

  products.forEach((p) => {
    const totalStock = parseInt(p.total_stock || 0);
    const statusHtml = p.is_published && !p.is_hidden
      ? '<span class="status-badge status-confirmed">Published</span>'
      : '<span class="status-badge status-cancelled">Hidden</span>';
    const stockHtml = totalStock === 0 ? '<span style="color:#a33232;font-weight:600;">Out of Stock</span>' : totalStock;

    tableBody.innerHTML += `
      <tr>
        <td>${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.category_name || '-')}</td>
        <td>${formatMoney(parseFloat(p.price))}</td>
        <td>${stockHtml}</td>
        <td>${statusHtml}</td>
        <td>
          <button class="btn btn-outline btn-sm" onclick="editProduct(${p.id})">Edit</button>
          <button class="btn btn-outline btn-sm" style="color:#a33232;" onclick="deleteProduct(${p.id})">Delete</button>
        </td>
      </tr>
    `;
  });
}

window.editProduct = function (id) {
  const product = (window.__allProducts || []).find((p) => p.id === id);
  if (!product) return;

  editingProductId = id;
  modalTitle.textContent = 'Edit Product';
  productIdInput.value = product.id;
  productNameInput.value = product.name || '';
  productSlugInput.value = product.slug || '';
  productCategorySelect.value = product.category_id || '';
  productDescriptionInput.value = product.description || '';
  productPriceInput.value = product.price || '';
  productPublishedInput.checked = product.is_published === 1;
  productHiddenInput.checked = product.is_hidden === 1;

  openModal();
};

window.deleteProduct = async function (id) {
  if (!confirm('Are you sure you want to delete this product?')) return;
  try {
    await AdminAuth.apiFetch('/products/' + id, { method: 'DELETE' });
    showMessage('Product deleted.', 'success');
    loadProducts();
  } catch (err) {
    console.error(err);
    showMessage(err.message || 'Failed to delete product.', 'error');
  }
};

function openAddModal() {
  editingProductId = null;
  modalTitle.textContent = 'Add Product';
  productForm.reset();
  productPublishedInput.checked = true;
  productHiddenInput.checked = false;
  openModal();
}

function openModal() {
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  modal.style.display = 'none';
  document.body.style.overflow = '';
  editingProductId = null;
}

async function handleProductSave(e) {
  e.preventDefault();

  const name = productNameInput.value.trim();
  const slug = productSlugInput.value.trim();
  const category_id = parseInt(productCategorySelect.value);
  const description = productDescriptionInput.value.trim();
  const price = parseFloat(productPriceInput.value);
  const is_published = productPublishedInput.checked;
  const is_hidden = productHiddenInput.checked;

  if (!name || !slug || !category_id || isNaN(price)) {
    showMessage('Please fill in all required fields.', 'error');
    return;
  }

  const body = {
    name, slug, category_id, description, price,
    is_published, is_hidden,
  };

  try {
    if (editingProductId) {
      await AdminAuth.apiFetch('/products/' + editingProductId, {
        method: 'PUT',
        body: body,
      });
      showMessage('Product updated.', 'success');
    } else {
      await AdminAuth.apiFetch('/products', {
        method: 'POST',
        body: body,
      });
      showMessage('Product created.', 'success');
    }
    closeModal();
    loadProducts();
  } catch (err) {
    console.error(err);
    showMessage(err.message || 'Failed to save product.', 'error');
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

initProducts();
