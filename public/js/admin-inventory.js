/**
 * Admin Inventory - View and update per-size stock quantities.
 */

const tableBody = document.getElementById('inventory-table-body');
const messageEl = document.getElementById('inventory-message');
const logoutBtn = document.getElementById('admin-logout-btn');

async function initInventory() {
  const ok = await AdminAuth.requireAuth();
  if (!ok) return;

  logoutBtn.addEventListener('click', AdminAuth.logout);

  await loadInventory();
}

async function loadInventory() {
  try {
    const inventory = await AdminAuth.apiFetch('/inventory');
    renderInventory(inventory);
  } catch (err) {
    console.error('Failed to load inventory:', err);
    tableBody.innerHTML = `<tr><td colspan="4" style="color:#a33232;padding:1rem;">Failed to load inventory.</td></tr>`;
  }
}

function renderInventory(items) {
  tableBody.innerHTML = '';

  if (!items || items.length === 0) {
    tableBody.innerHTML = '<tr><td colspan="4" style="padding:1rem;color:#666;">No inventory records.</td></tr>';
    return;
  }

  // Group by product for display
  const grouped = {};
  items.forEach((item) => {
    if (!grouped[item.product_id]) {
      grouped[item.product_id] = {
        product_name: item.product_name,
        sizes: [],
      };
    }
    grouped[item.product_id].sizes.push(item);
  });

  let html = '';
  for (const [pid, group] of Object.entries(grouped)) {
    html += `<tr style="background:#f5f5f5;font-weight:600;"><td colspan="4">${escapeHtml(group.product_name)}</td></tr>`;
    group.sizes.forEach((item) => {
      const stockClass = item.stock_quantity === 0 ? 'text-danger' : '';
      html += `
        <tr>
          <td></td>
          <td>${escapeHtml(item.size_name)}</td>
          <td class="${stockClass}">${item.stock_quantity}</td>
          <td>
            <button class="btn btn-outline btn-sm" onclick="editStock(${item.product_id}, ${item.size_id}, ${item.stock_quantity}, '${escapeHtml(item.size_name)}')">
              Edit
            </button>
          </td>
        </tr>
      `;
    });
  }
  tableBody.innerHTML = html;

  // Inject edit stock UI after each row's Edit button
  // (simple approach: replace Edit button with inline form on click)
}

window.editStock = function (productId, sizeId, currentStock, sizeName) {
  // Find the row's actions cell and replace with inline editor
  const btn = event.target;
  const td = btn.parentElement;
  const row = td.parentElement;

  // Find the stock cell (2nd td after empty first col)
  const stockCell = row.children[2];

  td.innerHTML = `
    <input type="number" id="edit-stock-input" value="${currentStock}" min="0" style="width:70px;padding:0.4rem;border:1px solid #ccc;">
    <button class="btn btn-primary btn-sm" onclick="saveStock(${productId}, ${sizeId})">Save</button>
    <button class="btn btn-outline btn-sm" onclick="cancelEdit(this, '${currentStock}')">Cancel</button>
  `;

  stockCell.innerHTML = `<span id="edit-stock-display">${currentStock}</span>`;
  document.getElementById('edit-stock-input').focus();
};

window.cancelEdit = function (btn, currentStock) {
  const td = btn.parentElement;
  const row = td.parentElement;
  const stockCell = row.children[2];

  td.innerHTML = `<button class="btn btn-outline btn-sm" onclick="editStock(${row.dataset.pid || 0}, ${row.dataset.sid || 0}, ${currentStock}, '')">Edit</button>`;
  stockCell.textContent = currentStock;
};

async function saveStock(productId, sizeId) {
  const input = document.getElementById('edit-stock-input');
  const newStock = parseInt(input.value) || 0;

  if (isNaN(newStock) || newStock < 0) {
    showMessage('Please enter a valid stock quantity.', 'error');
    return;
  }

  try {
    await AdminAuth.apiFetch('/inventory/update', {
      method: 'POST',
      body: {
        productId: productId,
        sizeId: sizeId,
        stockQuantity: newStock,
        reason: 'Manual stock adjustment',
      },
    });

    showMessage('Stock updated successfully.', 'success');
    loadInventory();
  } catch (err) {
    console.error(err);
    showMessage(err.message || 'Failed to update stock.', 'error');
  }
}

function showMessage(text, type) {
  messageEl.textContent = text;
  messageEl.className = type;
  messageEl.style.display = 'block';
  setTimeout(() => { messageEl.style.display = 'none'; }, 4000);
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

initInventory();
