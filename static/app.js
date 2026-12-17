'use strict';
(() => {
  const I = Inventory;
  const BACKUP_KEY = 'kho-bia.last-backup.v1';
  const $ = (id) => document.getElementById(id);
  const esc = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const format = (number) => new Intl.NumberFormat('vi-VN').format(number);
  const itemText = (item) => {
    const p = state.products.find((p) => p.id === item.productId);
    return `${format(item.quantity)} ${(item.unit || 'case') === 'case' ? I.packLabel(p) : I.looseLabel(p)}`;
  };
  const dateText = (date) => date.split('-').reverse().join('/');
  const dateTimeText = (value) =>
    value ? new Date(value).toLocaleString('vi-VN', { hour12: false }) : 'Chưa ghi nhận giờ';
  const createdAtMarkup = (t) => `<div class="beer-sub">Giờ nhập: ${esc(dateTimeText(t.createdAt))}</div>`;
  const id = () =>
    globalThis.crypto?.randomUUID?.() || `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  let state = I.empty(),
    revision = null,
    storageProblem = 'Đang tải sổ kho…';
  let saving = false,
    loadId = 0,
    damagedData = null;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('kho-bia') : null;
  let page = 'overview',
    transactionType = 'in',
    editingId = null,
    editingOriginal = null,
    editingProductId = null,
    editingProductOriginal = null;
  let historyPage = 1,
    toastTimer,
    confirmCallback = null,
    reviewPreviewSnapshot = null;
  const PAGE_SIZE = 30;
  let pendingUndos = [],
    undoTimer;

  function renderUndo() {
    clearTimeout(undoTimer);
    pendingUndos = pendingUndos.filter(
      (entry) =>
        entry.expiresAt > Date.now() &&
        JSON.stringify(state.transactions.find((t) => t.id === entry.transaction.id)) ===
          JSON.stringify(entry.transaction)
    );
    $('transaction-undo').hidden = pendingUndos.length === 0;
    $('transaction-undo').innerHTML = pendingUndos
      .map(
        (entry) =>
          `<div class="undo-entry"><p>${entry.previous ? 'Đã sửa' : 'Đã lưu'} phiếu ${entry.transaction.type === 'in' ? 'nhập' : 'xuất'} ${dateText(entry.transaction.date)} · ${esc(I.itemSummary(state, entry.transaction.items))}<br><span class="small muted">Có thể hoàn tác trong 30 giây sau khi lưu.</span></p><button class="btn compact" data-undo-transaction="${esc(entry.transaction.id)}">Undo</button></div>`
      )
      .join('');
    if (pendingUndos.length)
      undoTimer = setTimeout(
        renderUndo,
        Math.max(1, Math.min(...pendingUndos.map((entry) => entry.expiresAt)) - Date.now())
      );
  }

  function notify(message, error = false) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').classList.toggle('error', error);
    $('toast').hidden = false;
    toastTimer = setTimeout(
      () => {
        $('toast').hidden = true;
      },
      error ? 6500 : 3500
    );
  }
  function showError(target, message) {
    $(target).textContent = message;
    $(target).hidden = !message;
  }
  function renderStorageStatus() {
    const warning = $('storage-warning');
    warning.hidden = !storageProblem;
    warning.textContent = storageProblem;
    if (storageProblem && location.protocol !== 'file:') {
      const retry = document.createElement('button');
      retry.className = 'btn compact';
      retry.textContent = 'Thử lại';
      retry.onclick = () => refresh();
      warning.append(' ', retry);
    }
    $('local-status').innerHTML =
      icon(storageProblem ? 'info' : 'shield') +
      '<span>' +
      (storageProblem ? 'Cần kiểm tra lưu trữ' : 'Lưu trên máy chủ') +
      '</span>';
    $('import-json').disabled = revision === null;
    $('export-json').disabled = revision === null && damagedData === null;
  }

  async function refresh() {
    if (saving) return;
    const requestId = ++loadId;
    const previous = revision;
    try {
      const result = await InventoryAPI.read();
      if (requestId !== loadId) return;
      if (revision === result.revision && !storageProblem) return;
      revision = result.revision;
      try {
        state = I.validate(result.data);
      } catch (error) {
        damagedData = JSON.stringify(result.data);
        throw error;
      }
      damagedData = null;
      storageProblem = '';
      if (previous !== null && revision !== previous) {
        notify('Sổ kho đã cập nhật từ tab hoặc thiết bị khác. Hãy kiểm tra phiếu đang nhập trước khi lưu.', true);
      }
    } catch (error) {
      if (requestId !== loadId) return;
      storageProblem =
        damagedData !== null
          ? 'Sổ kho bị lỗi. Hãy tải bản gốc trong mục Sao lưu và khôi phục từ JSON hợp lệ.'
          : error.message;
    }
    renderAll();
  }

  async function persist(next, restoring = false) {
    if (saving) throw new Error('Đang lưu sổ kho.');
    if (revision === null || (storageProblem && !(restoring && damagedData !== null))) throw new Error(storageProblem);
    const clean = I.validate(next);
    if (new Blob([backupJSON(clean)]).size > 20 * 1024 * 1024) {
      throw new Error('Sổ kho vượt giới hạn sao lưu 20 MB. Chưa lưu thay đổi.');
    }
    ++loadId; // Bỏ qua kết quả đọc cũ nếu bắt đầu ghi trong lúc đang tải.
    saving = true;
    const target = document.querySelector('dialog[open]') || document.body;
    target.inert = true;
    try {
      const result = await InventoryAPI.save(revision, clean);
      revision = result.revision;
      state = clean;
      damagedData = null;
      storageProblem = '';
      channel?.postMessage(revision);
      renderAll();
      if (restoring) {
        pendingUndos = [];
        renderUndo();
        let saved;
        try {
          saved = await InventoryAPI.read();
        } catch {
          throw new Error('Đã ghi sổ kho nhưng chưa đọc lại được. Hãy tải lại trang để đối chiếu với bản sao.');
        }
        if (saved.revision !== revision || JSON.stringify(I.validate(saved.data)) !== JSON.stringify(clean)) {
          saving = false;
          await refresh();
          throw new Error('Sổ kho đã thay đổi sau khi nhập. Hãy đối chiếu lại với bản sao.');
        }
      }
    } catch (error) {
      if (error.status === 409) {
        saving = false;
        await refresh();
        throw new Error('Sổ kho đã thay đổi ở tab hoặc thiết bị khác. Hãy kiểm tra lại trước khi lưu.');
      }
      throw error;
    } finally {
      target.inert = false;
      saving = false;
    }
  }
  function changePage(next, scroll = true) {
    if (!['overview', 'history', 'catalog', 'backup'].includes(next)) return;
    page = next;
    document.querySelectorAll('[id^="page-"]').forEach((el) => {
      el.hidden = el.id !== `page-${page}`;
    });
    document
      .querySelectorAll('[data-page]')
      .forEach((el) => el.setAttribute('aria-current', el.dataset.page === page ? 'page' : 'false'));
    if (page === 'history') renderHistory();
    if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function initials(name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0] || '')
      .join('')
      .toLocaleUpperCase('vi');
  }
  function beerName(p) {
    return `<div class="beer-name"><span class="beer-mark" aria-hidden="true">${esc(initials(p.name))}</span><div><div class="beer-text">${esc(p.name)}</div><div class="beer-sub">${esc(I.packingText(p))}</div>${!p.active ? '<div class="beer-sub">Đã ngừng sử dụng</div>' : ''}</div></div>`;
  }
  function emptyBlock(title, description, action = '') {
    return `<div class="empty">${icon('box')}<h3>${esc(title)}</h3><p>${esc(description)}</p>${action}</div>`;
  }
  function renderOverview() {
    const date = I.dateValid($('snapshot-date').value) ? $('snapshot-date').value : I.today();
    const view = I.snapshot(state, date);
    const monthStart = date.slice(0, 7) + '-01';
    const month = I.periodTotals(state, monthStart, date);
    $('today-label').textContent = new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
    $('snapshot-caption').textContent =
      date === I.today() ? 'Cập nhật từ sổ nhập xuất của bạn' : `Đang xem số liệu ngày ${dateText(date)}`;
    $('total-stock').textContent = view.totalText;
    $('total-caption').textContent = `Tồn cuối ngày ${dateText(date)} · ${state.products.length} loại bia`;
    $('monthly-in').textContent = month.incomingText;
    $('monthly-out').textContent = month.outgoingText;
    $('total-sold').textContent = I.periodTotals(state, '1900-01-01', date).outgoingText;
    $('sold-caption').textContent = `Tổng lượng xuất từ đầu sổ đến hết ${dateText(date)}`;
    for (const type of ['in', 'out']) {
      const count = month.transactions.filter((t) => t.type === type).length;
      $(type === 'in' ? 'incoming-caption' : 'outgoing-caption').textContent =
        `${count ? `${format(count)} phiếu ${type === 'in' ? 'nhập' : 'xuất'}` : `Chưa có phiếu ${type === 'in' ? 'nhập' : 'xuất'}`} · ${dateText(monthStart)} – ${dateText(date)}`;
    }
    $('product-count').textContent = `${state.products.length} loại`;
    $('stock-date-caption').textContent = `Cuối ngày ${dateText(date)} · Bao gồm loại đã ngừng dùng`;
    $('stock-list').innerHTML = view.products.length
      ? `<div class="table-wrap"><table class="stock-table"><thead><tr><th scope="col">Loại bia</th><th scope="col" class="align-right">Tồn kho</th><th scope="col" class="align-right">Trạng thái</th></tr></thead><tbody>${I.sortedProducts(
          view.products
        )
          .map(
            (p) =>
              `<tr><td>${beerName(p)}</td><td class="align-right nowrap"><span class="stock-quantity num ${p.stock === 0 ? 'zero' : ''}">${esc(I.quantityText(p.stockUnits, p))}</span></td><td class="align-right"><span class="tag ${p.initialDate > date || !p.active ? 'inactive' : p.stock === 0 ? 'zero' : ''}">${p.initialDate > date ? 'Chưa bắt đầu' : !p.active ? 'Ngừng dùng' : p.stock === 0 ? 'Hết hàng' : 'Còn hàng'}</span></td></tr>`
          )
          .join('')}</tbody></table></div>`
      : emptyBlock(
          'Kho bia của bạn bắt đầu ở đây',
          'Thêm loại bia, quy cách và số thùng/két có sẵn. Sau đó ghi nhận nhập, xuất mỗi ngày.',
          '<button class="btn primary" data-add-product>Thêm loại bia đầu tiên</button>'
        );
    const recent = I.filterTransactions(state).slice(0, 5);
    const byId = new Map(state.products.map((p) => [p.id, p]));
    $('recent-list').innerHTML = recent.length
      ? `<div class="table-wrap"><table class="recent-table"><thead><tr><th scope="col">Ngày</th><th scope="col">Loại bia</th><th scope="col" class="align-right">Số lượng</th><th scope="col" class="recent-note">Ghi chú</th></tr></thead><tbody>${recent.map((t) => `<tr class="recent-row"><td class="nowrap">${dateText(t.date)}${createdAtMarkup(t)}${t.date > I.today() ? '<div class="beer-sub">Phiếu tương lai</div>' : ''}</td><td><div class="beer-text">${esc(byId.get(t.items[0].productId).name)}</div>${t.items.length > 1 ? `<div class="beer-sub">và ${t.items.length - 1} loại khác</div>` : ''}</td><td class="align-right signed num ${t.type === 'out' ? 'out' : ''}">${t.type === 'in' ? '+' : '−'}${esc(I.itemSummary(state, t.items))}</td><td class="recent-note notes-cell">${esc(t.note || '—')}<div class="recent-person">${esc(t.operator || 'Chưa ghi tên')}</div></td></tr>`).join('')}</tbody></table></div>`
      : emptyBlock('Chưa có giao dịch', 'Những phiếu nhập và xuất sẽ xuất hiện ở đây sau khi bạn lưu.');
  }
  function reviewBadge(t, reviews) {
    const review = I.reviewFor(t, reviews);
    return review
      ? `<span class="tag">Đã xác nhận</span><div class="beer-sub">${esc(review.reviewer)}</div>`
      : '<span class="tag zero">Chưa xác nhận</span>';
  }
  function renderReviews() {
    const date = $('snapshot-date').value || I.today();
    const end = date > I.today() ? I.today() : date;
    const reviews = I.reviewStatuses(state);
    const pending = state.transactions.filter(
      (t) => t.date >= date.slice(0, 7) + '-01' && t.date <= end && !I.reviewFor(t, reviews)
    );
    $('review-pending').textContent = `${format(pending.length)} phiếu chưa xác nhận trong tháng`;
    const last = reviews.find((r) => r.valid);
    $('review-summary').textContent = last
      ? `Đã xem ${dateText(last.from)} – ${dateText(last.to)} · ${last.reviewer}. Có thể xác nhận gộp nhiều ngày.`
      : 'Quản lý có thể xem và xác nhận một ngày hoặc gộp những ngày còn thiếu.';
    $('review-history-label').textContent = `Lịch sử xác nhận (${format(reviews.length)} mốc)`;
    $('review-list').innerHTML = reviews.length
      ? reviews
          .map(
            (r) =>
              `<div class="review-entry"><div><strong>${dateText(r.from)} – ${dateText(r.to)}</strong><p>${esc(r.reviewer)} · ${new Date(r.confirmedAt).toLocaleString('vi-VN')}</p></div><span class="tag ${r.valid ? '' : 'zero'}">${r.valid ? 'Đã xem' : 'Cần xem lại · phiếu đã thay đổi'}</span></div>`
          )
          .join('')
      : '<p class="muted small" style="padding:0 24px 16px">Chưa có mốc xác nhận nào.</p>';
    $('open-review').disabled = !!storageProblem;
  }
  function renderReviewPreview() {
    const from = $('review-from').value,
      to = $('review-to').value;
    reviewPreviewSnapshot = null;
    const valid = I.dateValid(from) && I.dateValid(to) && from <= to && to <= I.today();
    $('save-review').disabled = !valid || !!storageProblem;
    if (!valid) {
      showError('review-error', 'Chọn khoảng ngày hợp lệ, từ ngày bắt đầu đến hết hôm nay.');
      $('review-preview').innerHTML = '';
      $('review-preview-summary').textContent = 'Chưa có khoảng ngày hợp lệ.';
      return;
    }
    showError('review-error', '');
    const totals = I.periodTotals(state, from, to);
    reviewPreviewSnapshot = I.reviewSnapshot(state, from, to);
    $('review-preview-summary').textContent =
      `${format(totals.transactions.length)} phiếu · Nhập ${totals.incomingText} · Xuất ${totals.outgoingText}${!totals.transactions.length ? ' · Xác nhận khoảng ngày không phát sinh giao dịch.' : ''}`;
    const names = new Map(state.products.map((p) => [p.id, p.name]));
    $('review-preview').innerHTML = totals.transactions.length
      ? `<table><thead><tr><th>Ngày</th><th>Loại bia / số lượng</th><th>Người thực hiện</th><th>Ghi chú</th></tr></thead><tbody>${totals.transactions.map((t) => `<tr><td class="nowrap">${dateText(t.date)}${createdAtMarkup(t)}<br><span class="tag ${t.type === 'out' ? 'out' : ''}">${t.type === 'in' ? 'Nhập' : 'Xuất'}</span></td><td>${t.items.map((i) => `<div>${esc(names.get(i.productId))} · <strong>${esc(itemText(i))}</strong></div>`).join('')}</td><td class="person-cell">${esc(t.operator || 'Chưa ghi tên')}</td><td class="notes-cell">${esc(t.note || '—')}</td></tr>`).join('')}</tbody></table>`
      : '<p class="muted small" style="padding:20px">Không có phiếu nhập xuất trong khoảng ngày này.</p>';
  }
  function openReview() {
    const selected = $('snapshot-date').value || I.today();
    const end = selected > I.today() ? I.today() : selected;
    const reviews = I.reviewStatuses(state);
    const pending = state.transactions
      .filter((t) => t.date >= end.slice(0, 7) + '-01' && t.date <= end && !I.reviewFor(t, reviews))
      .sort((a, b) => a.date.localeCompare(b.date));
    $('review-from').value = pending[0]?.date || end;
    $('review-to').value = end;
    $('review-from').max = I.today();
    $('review-to').max = I.today();
    $('reviewer-name').value = reviews[0]?.reviewer || '';
    renderReviewPreview();
    $('review-dialog').showModal();
  }
  function filterValues() {
    return {
      from: $('filter-from').value,
      to: $('filter-to').value,
      productId: $('filter-product').value,
      type: $('filter-type').value,
    };
  }
  function filtersValid() {
    const filters = filterValues();
    const valid =
      (!filters.from || I.dateValid(filters.from)) &&
      (!filters.to || I.dateValid(filters.to)) &&
      (!filters.from || !filters.to || filters.from <= filters.to);
    showError(
      'filter-error',
      valid ? '' : 'Khoảng ngày không hợp lệ. Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.'
    );
    return valid;
  }
  function renderHistory() {
    const filters = filterValues();
    if (!filtersValid()) {
      $('history-count').textContent = 'Vui lòng kiểm tra khoảng ngày.';
      $('history-list').innerHTML = '';
      $('history-pagination').hidden = true;
      return;
    }
    const transactions = I.filterTransactions(state, filters);
    const rows = transactions.flatMap((t) =>
      t.items.filter((item) => !filters.productId || item.productId === filters.productId).map((item) => ({ t, item }))
    );
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    historyPage = Math.max(1, Math.min(historyPage, totalPages));
    const shown = rows.slice((historyPage - 1) * PAGE_SIZE, historyPage * PAGE_SIZE);
    const byId = new Map(state.products.map((p) => [p.id, p]));
    const reviews = I.reviewStatuses(state);
    $('history-count').textContent =
      `${format(transactions.length)} phiếu · ${format(rows.length)} dòng chi tiết${filters.from && filters.from === filters.to ? ` · Ngày ${dateText(filters.from)}` : ''}. Sửa hoặc xóa áp dụng cho toàn bộ phiếu.`;
    $('history-list').innerHTML = shown.length
      ? `<div class="table-wrap"><table class="history-table"><thead><tr><th scope="col">Ngày giao dịch</th><th scope="col">Loại bia</th><th scope="col">Hình thức</th><th scope="col" class="align-right">Nhập</th><th scope="col" class="align-right">Xuất</th><th scope="col">Người thực hiện</th><th scope="col">Ghi chú</th><th scope="col">Xác nhận</th><th scope="col" class="align-right">Thao tác</th></tr></thead><tbody>${shown.map(({ t, item }) => `<tr><td class="nowrap">${dateText(t.date)}${createdAtMarkup(t)}${t.date > I.today() ? '<div class="beer-sub">Phiếu tương lai</div>' : ''}${t.items.length > 1 ? `<div class="beer-sub">Phiếu ${t.items.length} loại bia</div>` : ''}</td><td>${beerName(byId.get(item.productId))}</td><td><span class="tag ${t.type === 'out' ? 'out' : ''}">${t.type === 'in' ? 'Nhập kho' : 'Xuất kho'}</span></td><td class="align-right num qty-in">${t.type === 'in' ? '+' + esc(itemText(item)) : '—'}</td><td class="align-right num qty-out">${t.type === 'out' ? '−' + esc(itemText(item)) : '—'}</td><td class="person-cell">${esc(t.operator || 'Chưa ghi tên')}</td><td class="notes-cell">${esc(t.note || '—')}</td><td class="person-cell">${reviewBadge(t, reviews)}</td><td><div class="row-actions"><button class="icon-btn" data-edit-transaction="${esc(t.id)}" aria-label="Sửa phiếu ${dateText(t.date)} ${esc(byId.get(item.productId).name)}" title="Sửa toàn bộ phiếu">${icon('edit')}</button><button class="icon-btn delete" data-delete-transaction="${esc(t.id)}" aria-label="Xóa phiếu ${dateText(t.date)} ${esc(byId.get(item.productId).name)}" title="Xóa toàn bộ phiếu">${icon('trash')}</button></div></td></tr>`).join('')}</tbody></table></div>`
      : emptyBlock(
          state.transactions.length ? 'Không tìm thấy giao dịch' : 'Sổ kho chưa có giao dịch',
          state.transactions.length
            ? 'Thử thay đổi bộ lọc hoặc mở rộng khoảng ngày.'
            : 'Tạo phiếu nhập hoặc xuất từ màn hình Tổng quan.'
        );
    $('history-pagination').hidden = totalPages <= 1;
    $('history-pagination').innerHTML =
      `<span>Trang ${historyPage} / ${totalPages} · ${PAGE_SIZE} dòng mỗi trang</span><div class="pagination-controls"><button class="btn compact" data-history-prev ${historyPage === 1 ? 'disabled' : ''}>Trang trước</button><button class="btn compact" data-history-next ${historyPage === totalPages ? 'disabled' : ''}>Trang sau</button></div>`;
  }
  function renderCatalog() {
    const products = I.sortedProducts(I.snapshot(state, I.today()).products);
    $('catalog-count').textContent = `${products.length} loại`;
    $('catalog-list').innerHTML = products.length
      ? `<div class="table-wrap"><table class="catalog-table"><thead><tr><th scope="col">Loại bia</th><th scope="col" class="align-right">Tồn đầu kỳ</th><th scope="col">Ngày bắt đầu</th><th scope="col" class="align-right">Tồn hôm nay</th><th scope="col">Trạng thái</th><th scope="col" class="align-right">Thao tác</th></tr></thead><tbody>${products.map((p) => `<tr><td>${beerName(p)}</td><td class="align-right num">${format(p.initialStock)} ${esc(I.packLabel(p))}</td><td class="nowrap">${dateText(p.initialDate)}</td><td class="align-right num"><strong>${esc(I.quantityText(p.stockUnits, p))}</strong></td><td><span class="tag ${p.active ? '' : 'inactive'}">${p.active ? 'Đang sử dụng' : 'Ngừng dùng'}</span></td><td><div class="row-actions"><button class="icon-btn" data-edit-product="${esc(p.id)}" aria-label="Sửa ${esc(p.name)}" title="Sửa tên và tồn đầu kỳ">${icon('edit')}</button><button class="btn compact ghost" data-toggle-product="${esc(p.id)}">${p.active ? 'Ngừng dùng' : 'Dùng lại'}</button></div></td></tr>`).join('')}</tbody></table></div>`
      : emptyBlock(
          'Thêm loại bia đầu tiên',
          'Khai báo tên bia, quy cách, tồn đầu kỳ và ngày bạn bắt đầu theo dõi.',
          '<button class="btn primary" data-add-product>Thêm loại bia</button>'
        );
  }
  function renderBackup() {
    $('backup-summary').textContent =
      `${format(state.products.length)} loại bia · ${format(state.transactions.length)} phiếu nhập xuất · ${format(state.reviews.length)} mốc xác nhận`;
    try {
      const last = localStorage.getItem(BACKUP_KEY);
      const date = last ? new Date(last) : null;
      $('last-backup').textContent =
        date && Number.isFinite(date.getTime())
          ? `Lần tải bản sao gần nhất: ${date.toLocaleString('vi-VN')}`
          : 'Chưa tải bản sao JSON trên trình duyệt này.';
    } catch {
      $('last-backup').textContent = '';
    }
  }
  function renderFilterOptions() {
    const selected = $('filter-product').value;
    $('filter-product').innerHTML =
      '<option value="">Tất cả loại bia</option>' +
      I.sortedProducts(state.products)
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.active ? '' : ' (ngừng dùng)'}</option>`)
        .join('');
    if (state.products.some((p) => p.id === selected)) $('filter-product').value = selected;
  }
  function renderAll() {
    renderStorageStatus();
    renderOverview();
    renderReviews();
    renderFilterOptions();
    renderHistory();
    renderCatalog();
    renderBackup();
    refreshEditorProducts();
    renderUndo();
  }
  function existingEditedTransaction() {
    return editingId ? state.transactions.find((t) => t.id === editingId) : null;
  }
  function allowedProducts() {
    const prior = existingEditedTransaction()?.items || [];
    return state.products.filter((p) => p.active || prior.some((item) => item.productId === p.id));
  }
  function optionsFor(selected) {
    const allowed = allowedProducts();
    const selectedProduct = state.products.find((p) => p.id === selected);
    if (selectedProduct && !allowed.some((p) => p.id === selected)) allowed.push(selectedProduct);
    return (
      '<option value="">Chọn loại bia</option>' +
      I.sortedProducts(allowed)
        .map(
          (p) =>
            `<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)}${p.active ? '' : ' (ngừng dùng)'}</option>`
        )
        .join('')
    );
  }
  function addItem(item = { productId: '', quantity: '' }) {
    if ($('transaction-items').children.length >= 500) {
      notify('Mỗi phiếu tối đa 500 loại bia.', true);
      return;
    }
    const row = document.createElement('div');
    row.className = 'item-row';
    row.innerHTML = `<select class="item-product" aria-label="Loại bia" required>${optionsFor(item.productId)}</select><input class="item-quantity" aria-label="Số lượng" type="number" min="1" step="1" max="9007199254740991" required placeholder="0" value="${esc(item.quantity)}"><select class="item-unit" aria-label="Đơn vị"><option value="case" ${!['can', 'bottle'].includes(item.unit) ? 'selected' : ''}>Thùng</option><option value="${item.unit === 'bottle' ? 'bottle' : 'can'}" ${['can', 'bottle'].includes(item.unit) ? 'selected' : ''}>Lon/chai</option></select><button class="icon-btn delete" type="button" data-remove-item aria-label="Xóa dòng bia" title="Xóa dòng">${icon('close')}</button><div class="line-help"></div>`;
    $('transaction-items').append(row);
    updateEditor();
  }
  function refreshEditorProducts() {
    document.querySelectorAll('.item-product').forEach((select) => {
      const selected = select.value;
      select.innerHTML = optionsFor(selected);
    });
    $('no-products').hidden = allowedProducts().length > 0;
    $('save-transaction').disabled = allowedProducts().length === 0 || !!storageProblem;
    $('add-item').disabled = allowedProducts().length === 0 || !!storageProblem;
    updateEditor();
  }
  function updateEditor() {
    const date = $('transaction-date').value;
    const base = { ...state, transactions: state.transactions.filter((t) => t.id !== editingId) };
    const balances = I.dateValid(date) ? I.snapshot(base, date).products : [];
    const entries = [];
    let overflow = false;
    document.querySelectorAll('.item-row').forEach((row) => {
      const p = state.products.find((p) => p.id === row.querySelector('.item-product').value);
      const balance = balances.find((b) => b.id === p?.id);
      const unit = row.querySelector('.item-unit');
      const loose = unit.value !== 'case';
      unit.innerHTML = `<option value="case">${I.packLabel(p) === 'két' ? 'Két' : 'Thùng'}</option><option value="${I.baseUnit(p)}">${I.looseLabel(p) === 'chai' ? 'Chai' : 'Lon'}</option>`;
      unit.value = loose ? I.baseUnit(p) : 'case';
      const q = Number(row.querySelector('input').value);
      if (p && I.quantityValid(q)) {
        try {
          entries.push({ product: p, quantity: I.toUnits({ quantity: q, unit: unit.value }, p) });
        } catch {
          overflow = true;
        }
      }
      row.querySelector('.line-help').textContent = p
        ? `${I.packingText(p)} · ${p.initialDate > date ? `Bắt đầu theo dõi từ ${dateText(p.initialDate)}` : balance ? `Tồn cuối ngày ${dateText(date)}: ${I.quantityText(balance.stockUnits, p)}${editingId ? ' (chưa tính phiếu đang sửa)' : ''}` : 'Chọn ngày hợp lệ để xem tồn.'}`
        : '';
    });
    try {
      $('editor-total').textContent = overflow ? 'Vượt giới hạn tính toán' : I.quantitySummary(entries);
    } catch {
      $('editor-total').textContent = 'Vượt giới hạn tính toán';
    }
    $('transaction-date-hint').textContent =
      date > I.today()
        ? 'Phiếu tương lai: số tồn hôm nay chưa thay đổi khi lưu.'
        : 'Có thể chọn ngày trước đó để bổ sung sổ kho.';
    document.querySelectorAll('[data-remove-item]').forEach((button) => {
      button.disabled = $('transaction-items').children.length <= 1;
    });
  }
  function setType(type) {
    transactionType = type;
    document
      .querySelectorAll('[data-type]')
      .forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.type === type)));
    $('save-transaction-label').textContent =
      `${editingId ? 'Lưu thay đổi phiếu' : 'Lưu phiếu'} ${type === 'in' ? 'nhập' : 'xuất'}`;
    $('save-transaction').classList.toggle('outgoing', type === 'out');
    $('save-transaction').classList.toggle('primary', type === 'in');
  }
  function resetEditor(type = transactionType) {
    editingId = null;
    editingOriginal = null;
    const operator = $('transaction-operator').value;
    $('transaction-form').reset();
    $('transaction-date').value = I.today();
    $('transaction-operator').value = operator;
    $('transaction-items').innerHTML = '';
    addItem();
    $('editor-title').textContent = 'Tạo phiếu nhanh';
    $('editor-subtitle').textContent = 'Nhập nhiều loại bia trong một lần';
    $('transaction-created-at').textContent = 'Giờ nhập phiếu được tự động ghi khi lưu.';
    $('cancel-edit').hidden = true;
    showError('transaction-error', '');
    setType(type);
    refreshEditorProducts();
  }
  function focusEditor() {
    changePage('overview', false);
    $('quick-panel').scrollIntoView({ behavior: 'instant', block: 'start' });
    $('transaction-date').focus({ preventScroll: true });
  }
  function confirmAction(title, copy, label, callback, danger = false) {
    $('confirm-title').textContent = title;
    $('confirm-copy').textContent = copy;
    $('confirm-action').textContent = label;
    $('confirm-action').className = `btn ${danger ? 'danger' : 'primary'}`;
    showError('confirm-error', '');
    confirmCallback = callback;
    $('confirm-dialog').showModal();
  }
  function newTransaction(type) {
    const hasDraft =
      editingId ||
      $('transaction-note').value.trim() ||
      [...document.querySelectorAll('.item-row')].some(
        (row) => row.querySelector('.item-product').value || row.querySelector('input').value
      );
    const start = () => {
      resetEditor(type);
      focusEditor();
    };
    if (hasDraft)
      confirmAction(
        'Tạo phiếu mới?',
        'Nội dung phiếu đang nhập chưa được lưu. Bỏ nội dung này để tạo phiếu mới?',
        'Tạo phiếu mới',
        start
      );
    else start();
  }
  function editTransaction(transactionId) {
    const t = state.transactions.find((t) => t.id === transactionId);
    if (!t) return;
    const begin = () => {
      editingId = t.id;
      editingOriginal = JSON.stringify(t);
      $('transaction-date').value = t.date;
      $('transaction-note').value = t.note;
      $('transaction-operator').value = t.operator || '';
      $('transaction-items').innerHTML = '';
      t.items.forEach(addItem);
      $('editor-title').textContent = 'Chỉnh sửa phiếu';
      $('editor-subtitle').textContent = `Ngày ${dateText(t.date)} · ${t.items.length} loại bia`;
      $('transaction-created-at').textContent = `Giờ nhập phiếu: ${dateTimeText(t.createdAt)}`;
      $('cancel-edit').hidden = false;
      showError('transaction-error', '');
      setType(t.type);
      refreshEditorProducts();
      focusEditor();
    };
    const hasDraft =
      editingId ||
      $('transaction-note').value.trim() ||
      [...document.querySelectorAll('.item-row')].some(
        (row) => row.querySelector('.item-product').value || row.querySelector('input').value
      );
    if (hasDraft)
      confirmAction(
        'Mở phiếu để chỉnh sửa?',
        'Nội dung phiếu đang nhập chưa được lưu. Bỏ nội dung này để chỉnh sửa phiếu đã chọn?',
        'Mở phiếu',
        begin
      );
    else begin();
  }
  function updatePackingFields() {
    const p = { baseUnit: $('product-base-unit').value, packSize: Number($('product-pack-size').value) };
    $('product-initial-label').textContent = `Tồn đầu kỳ (${I.packLabel(p)})`;
    $('product-packing-hint').textContent = $('product-pack-size').disabled
      ? 'Có thể đổi lon/chai: đơn vị trên toàn bộ phiếu liên quan sẽ đổi theo, số lượng giữ nguyên. Số lon/chai mỗi thùng/két được giữ cố định.'
      : `Ví dụ: 1 ${I.packLabel(p)} có ${p.packSize > 0 ? p.packSize : '…'} ${I.looseLabel(p)}. Có thể nhập 24, 28 hoặc số nguyên dương khác.`;
  }
  $('product-base-unit').addEventListener('change', updatePackingFields);
  $('product-pack-size').addEventListener('input', updatePackingFields);
  function openProduct(productId = null) {
    const p = state.products.find((p) => p.id === productId);
    editingProductId = p?.id || null;
    editingProductOriginal = p ? JSON.stringify(p) : null;
    $('product-dialog-title').textContent = p ? 'Chỉnh sửa loại bia' : 'Thêm loại bia';
    $('product-name').value = p?.name || '';
    $('product-base-unit').value = I.baseUnit(p);
    $('product-pack-size').value = I.packSize(p);
    const used = p && state.transactions.some((t) => t.items.some((i) => i.productId === p.id));
    $('product-base-unit').disabled = false;
    $('product-pack-size').disabled = !!used;
    updatePackingFields();
    $('product-initial').value = p?.initialStock ?? 0;
    $('product-date').value = p?.initialDate || I.today();
    showError('product-error', '');
    $('product-dialog').showModal();
    $('product-name').focus();
  }
  function download(content, filename, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function openStockReport() {
    if (storageProblem) {
      notify('Dữ liệu đang lưu cần được kiểm tra trước khi xuất.', true);
      return;
    }
    const date = $('snapshot-date').value;
    if (!I.dateValid(date)) {
      notify('Vui lòng chọn ngày xem tồn hợp lệ trước khi xuất.', true);
      return;
    }
    const view = I.snapshot(state, date);
    const products = I.sortedProducts(view.products);
    $('stock-report').innerHTML =
      `<h2>BÁO CÁO TỒN KHO BIA</h2><p>Tồn cuối ngày: <strong>${dateText(date)}</strong></p><p class="report-note">Lập báo cáo lúc: ${esc(dateTimeText(new Date().toISOString()))}</p><table><thead><tr><th scope="col">Loại bia</th><th scope="col">Quy cách</th><th scope="col" class="align-right">Tồn kho</th></tr></thead><tbody>${products.length ? products.map((p) => `<tr><td>${esc(p.name)}</td><td class="align-right num">${esc(I.packingText(p))}</td><td class="align-right num">${esc(I.quantityText(p.stockUnits, p))}</td></tr>`).join('') : '<tr><td colspan="3">Chưa có loại bia trong kho.</td></tr>'}</tbody></table><p class="report-total">Tổng tồn kho: ${esc(view.totalText)}</p><p class="report-note">Tồn quy đổi theo quy cách từng loại. Tổng nhiều quy cách được tách theo lon/chai. Bao gồm cả loại bia đã ngừng dùng và loại có tồn bằng 0.</p>`;
    // In ngoài dialog để bảng dài phân trang đúng, không bị lặp do lớp modal.
    $('stock-report-print').innerHTML = $('stock-report').innerHTML;
    document.body.classList.add('printing-stock');
    $('stock-report-dialog').showModal();
  }
  $('stock-pdf').addEventListener('click', openStockReport);
  $('stock-report-dialog').addEventListener('close', () => document.body.classList.remove('printing-stock'));
  $('print-stock').addEventListener('click', () => {
    const title = document.title;
    document.title = `kho-bia-ton-kho-${$('snapshot-date').value}`;
    try {
      window.print();
    } finally {
      document.title = title;
    }
  });
  function backupJSON(data) {
    return JSON.stringify({ ...data, exportedAt: new Date().toISOString() });
  }
  function exportJSON() {
    if (damagedData !== null) {
      download(damagedData, 'kho-bia-du-lieu-goc.json', 'application/json');
      return;
    }
    if (revision === null) {
      notify(storageProblem, true);
      return;
    }
    download(
      backupJSON(state),
      `kho-bia-sao-luu-${I.today()}-${Date.now()}.json`,
      'application/json;charset=utf-8'
    );
    try {
      localStorage.setItem(BACKUP_KEY, new Date().toISOString());
    } catch {
      /* Bản sao vẫn đã được tải nếu không lưu được mốc thời gian. */
    }
    renderBackup();
    notify('Đã tạo file sao lưu JSON. Hãy giữ file ở nơi an toàn.');
  }
  function exportCSV(filtered = true) {
    if (storageProblem) {
      notify('Dữ liệu đang lưu cần được kiểm tra trước khi xuất.', true);
      return;
    }
    if (filtered && !filtersValid()) {
      notify('Vui lòng kiểm tra khoảng ngày trước khi xuất CSV.', true);
      return;
    }
    download(
      I.csv(state, filtered ? filterValues() : {}),
      `kho-bia-lich-su-${I.today()}.csv`,
      'text/csv;charset=utf-8'
    );
    notify(filtered ? 'Đã xuất CSV theo bộ lọc hiện tại.' : 'Đã xuất toàn bộ lịch sử CSV.');
  }

  $('transaction-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('transaction-error', '');
    try {
      if (editingId && JSON.stringify(existingEditedTransaction()) !== editingOriginal)
        throw new Error('Phiếu này đã bị thay đổi hoặc xóa ở tab khác. Hãy mở lại phiếu từ lịch sử.');
      const allowed = new Set(allowedProducts().map((p) => p.id));
      const items = [...document.querySelectorAll('.item-row')].map((row) => ({
        productId: row.querySelector('.item-product').value,
        quantity: Number(row.querySelector('input').value),
        unit: row.querySelector('.item-unit').value,
      }));
      if (items.some((item) => !allowed.has(item.productId)))
        throw new Error('Không thể tạo phiếu cho loại bia đã ngừng dùng. Hãy bật sử dụng lại trong danh mục.');
      const t = {
        id: editingId || id(),
        date: $('transaction-date').value,
        type: transactionType,
        items,
        note: $('transaction-note').value,
        operator: $('transaction-operator').value.trim(),
      };
      if (!t.operator) throw new Error('Vui lòng nhập tên người thực hiện nhập hoặc xuất kho.');
      const edited = !!editingId;
      const previous = existingEditedTransaction();
      // Giữ thời điểm tạo khi sửa; phiếu cũ thiếu giờ vẫn giữ nguyên.
      if (!edited) t.createdAt = new Date().toISOString();
      else if (existingEditedTransaction().createdAt) t.createdAt = existingEditedTransaction().createdAt;
      const next = {
        ...state,
        transactions: edited
          ? state.transactions.map((old) => (old.id === editingId ? t : old))
          : [...state.transactions, t],
      };
      await persist(next);
      pendingUndos = pendingUndos.filter((entry) => entry.transaction.id !== t.id);
      pendingUndos.push({
        transaction: state.transactions.find((saved) => saved.id === t.id),
        previous,
        expiresAt: Date.now() + 30000,
      });
      renderUndo();
      resetEditor();
      notify(
        (edited ? 'Đã cập nhật phiếu và tính lại tồn kho.' : `Đã lưu phiếu ${t.type === 'in' ? 'nhập' : 'xuất'} kho.`) +
          ' Có thể Undo trong 30 giây.'
      );
    } catch (error) {
      showError('transaction-error', error.message);
      $('transaction-error').scrollIntoView({ block: 'nearest' });
    }
  });
  $('open-review').addEventListener('click', openReview);
  $('review-from').addEventListener('change', renderReviewPreview);
  $('review-to').addEventListener('change', renderReviewPreview);
  $('review-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const from = $('review-from').value,
        to = $('review-to').value;
      if (!I.dateValid(from) || !I.dateValid(to) || from > to || to > I.today())
        throw new Error('Khoảng ngày xác nhận không hợp lệ.');
      if (reviewPreviewSnapshot === null || I.reviewSnapshot(state, from, to) !== reviewPreviewSnapshot) {
        renderReviewPreview();
        throw new Error('Phiếu đã thay đổi trong lúc xem. Danh sách đã cập nhật; hãy kiểm tra lại trước khi xác nhận.');
      }
      const review = {
        id: id(),
        from,
        to,
        reviewer: $('reviewer-name').value.trim(),
        confirmedAt: new Date().toISOString(),
        snapshot: reviewPreviewSnapshot,
      };
      await persist({ ...state, reviews: [...state.reviews, review] });
      $('review-dialog').close();
      notify('Đã lưu người xác nhận và khoảng ngày đã xem.');
    } catch (error) {
      showError('review-error', error.message);
    }
  });
  $('product-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const existing = state.products.find((p) => p.id === editingProductId);
      if (editingProductId && JSON.stringify(existing) !== editingProductOriginal)
        throw new Error('Loại bia này đã thay đổi ở tab khác. Hãy đóng cửa sổ và mở lại để chỉnh sửa.');
      const p = {
        id: editingProductId || id(),
        name: $('product-name').value.trim(),
        initialStock: Number($('product-initial').value),
        initialDate: $('product-date').value,
        active: existing?.active ?? true,
        baseUnit: $('product-base-unit').value,
        packSize: Number($('product-pack-size').value),
      };
      const wasEmpty = state.products.length === 0;
      await persist(I.updateProduct(state, p));
      $('product-dialog').close();
      if (wasEmpty && page === 'overview') {
        document.querySelector('.item-product').value = p.id;
        updateEditor();
      }
      notify(existing ? 'Đã cập nhật loại bia và tính lại tồn kho.' : 'Đã thêm loại bia. Bạn có thể tạo phiếu ngay.');
    } catch (error) {
      showError('product-error', error.message);
    }
  });
  $('confirm-action').addEventListener('click', async () => {
    try {
      const action = confirmCallback;
      if (action) await action();
      $('confirm-dialog').close();
    } catch (error) {
      showError('confirm-error', error.message);
    }
  });
  $('confirm-dialog').addEventListener('close', () => {
    confirmCallback = null;
  });
  $('transaction-items').addEventListener('input', updateEditor);
  $('transaction-items').addEventListener('change', () => {
    showError('transaction-error', '');
    updateEditor();
  });
  $('transaction-date').addEventListener('change', () => {
    showError('transaction-error', '');
    updateEditor();
  });
  $('add-item').addEventListener('click', () => {
    addItem();
    $('transaction-items').lastElementChild.querySelector('select').focus();
  });
  $('cancel-edit').addEventListener('click', () =>
    confirmAction('Hủy chỉnh sửa?', 'Bỏ các thay đổi chưa lưu của phiếu này?', 'Hủy chỉnh sửa', () => resetEditor())
  );
  $('snapshot-date').addEventListener('change', () => {
    if (!I.dateValid($('snapshot-date').value)) {
      $('snapshot-date').value = I.today();
      notify('Ngày không hợp lệ, đã trở về hôm nay.', true);
    }
    renderOverview();
    renderReviews();
  });
  $('snapshot-today').addEventListener('click', () => {
    $('snapshot-date').value = I.today();
    renderOverview();
    renderReviews();
  });
  $('history-filters').addEventListener('submit', (event) => event.preventDefault());
  $('history-filters').addEventListener('change', () => {
    historyPage = 1;
    renderHistory();
  });
  $('history-filters').addEventListener('reset', () =>
    setTimeout(() => {
      historyPage = 1;
      renderHistory();
    }, 0)
  );
  $('add-product').addEventListener('click', () => openProduct());
  $('add-first-product').addEventListener('click', () => openProduct());
  $('export-json').addEventListener('click', exportJSON);
  $('import-json').addEventListener('click', () => $('import-file').click());
  $('history-csv').addEventListener('click', () => exportCSV());
  $('backup-csv').addEventListener('click', () => exportCSV(false));
  $('open-help').addEventListener('click', () => $('help-dialog').showModal());
  $('import-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('File vượt quá 20 MB. Hãy chọn bản sao JSON của Kho Bia.');
      let parsed;
      try {
        parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      } catch {
        throw new Error('Không đọc được file JSON. Dữ liệu hiện tại được giữ nguyên.');
      }
      const imported = I.validate(parsed);
      const balance = I.snapshot(imported, I.today());
      const expectedRevision = revision;
      confirmAction(
        'Khôi phục dữ liệu kho?',
        `File: ${file.name}\n${imported.products.length} loại bia · ${imported.transactions.length} phiếu · ${imported.reviews.length} mốc xác nhận\nTồn cuối hôm nay: ${balance.totalText}\n\nToàn bộ dữ liệu hiện tại và phiếu đang nhập sẽ được thay thế. Hãy chắc chắn bạn đã tải bản sao trước khi tiếp tục.`,
        'Khôi phục dữ liệu',
        async () => {
          if (revision !== expectedRevision)
            throw new Error('Dữ liệu đã thay đổi trong lúc chờ khôi phục. Hãy hủy và chọn lại file để kiểm tra.');
          if (damagedData !== null || state.products.length || state.reviews.length) exportJSON();
          await persist(imported, true);
          resetEditor();
          historyPage = 1;
          $('snapshot-date').value = I.today();
          renderAll();
          notify('Đã khôi phục dữ liệu và kiểm tra tồn kho.');
        },
        true
      );
    } catch (error) {
      notify(error.message, true);
    }
  });
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.page) changePage(button.dataset.page);
    if (button.dataset.go) changePage(button.dataset.go);
    if (button.hasAttribute('data-add-product')) openProduct();
    if (button.dataset.type) {
      setType(button.dataset.type);
      showError('transaction-error', '');
    }
    if (button.dataset.newType) newTransaction(button.dataset.newType);
    if (button.dataset.close) $(button.dataset.close).close();
    if (button.hasAttribute('data-remove-item') && $('transaction-items').children.length > 1) {
      button.closest('.item-row').remove();
      updateEditor();
    }
    if (button.dataset.editTransaction) editTransaction(button.dataset.editTransaction);
    if (button.dataset.editProduct) openProduct(button.dataset.editProduct);
    if (button.dataset.undoTransaction) {
      const entry = pendingUndos.find((entry) => entry.transaction.id === button.dataset.undoTransaction);
      if (!entry) return;
      try {
        await persist(I.undoTransaction(state, entry));
        pendingUndos = pendingUndos.filter((other) => other !== entry);
        renderUndo();
        if (editingId === entry.transaction.id) resetEditor();
        notify('Đã hoàn tác phiếu và tính lại tồn kho.');
      } catch (error) {
        renderUndo();
        notify(error.message, true);
      }
    }
    if (button.dataset.deleteTransaction) {
      const t = state.transactions.find((t) => t.id === button.dataset.deleteTransaction);
      if (!t) return;
      const original = JSON.stringify(t);
      confirmAction(
        'Xóa toàn bộ phiếu?',
        `Phiếu ${t.type === 'in' ? 'nhập' : 'xuất'} ngày ${dateText(t.date)} gồm ${t.items.length} loại bia. Tồn kho sẽ được tính lại.\n\nThao tác này không thể hoàn tác; bạn có thể khôi phục nếu đã sao lưu JSON.`,
        'Xóa phiếu',
        async () => {
          if (JSON.stringify(state.transactions.find((old) => old.id === t.id)) !== original)
            throw new Error('Phiếu đã thay đổi ở tab khác. Hãy hủy và kiểm tra lại lịch sử.');
          await persist({ ...state, transactions: state.transactions.filter((old) => old.id !== t.id) });
          if (editingId === t.id) resetEditor();
          notify('Đã xóa phiếu và tính lại tồn kho.');
        },
        true
      );
    }
    if (button.dataset.toggleProduct) {
      const p = state.products.find((p) => p.id === button.dataset.toggleProduct);
      if (!p) return;
      try {
        await persist({
          ...state,
          products: state.products.map((old) => (old.id === p.id ? { ...old, active: !p.active } : old)),
        });
        notify(p.active ? `Đã ngừng sử dụng ${p.name}.` : `Đã bật sử dụng lại ${p.name}.`);
      } catch (error) {
        notify(error.message, true);
      }
    }
    if (button.hasAttribute('data-history-prev')) {
      historyPage--;
      renderHistory();
    }
    if (button.hasAttribute('data-history-next')) {
      historyPage++;
      renderHistory();
    }
  });
  document.querySelector('.brand').addEventListener('click', (event) => {
    event.preventDefault();
    changePage('overview');
  });
  window.addEventListener('storage', (event) => {
    if (event.key === BACKUP_KEY) renderBackup();
  });
  channel?.addEventListener('message', (event) => {
    if (event.data > revision && location.protocol !== 'file:') refresh();
  });
  let lastToday = I.today();
  window.addEventListener('focus', () => {
    if (location.protocol !== 'file:' && !document.body.inert) refresh();
    const nextToday = I.today();
    if (nextToday !== lastToday) {
      if ($('snapshot-date').value === lastToday) $('snapshot-date').value = nextToday;
      if (!editingId && $('transaction-date').value === lastToday) $('transaction-date').value = nextToday;
      lastToday = nextToday;
      renderAll();
    }
  });
  $('snapshot-date').value = I.today();
  resetEditor('in');
  if (location.protocol === 'file:') {
    // Cùng đường dẫn file cũ để có thể tải bản gốc trước khi chuyển sang server.
    try {
      damagedData = localStorage.getItem('kho-bia.data.v1');
    } catch {
      /* Có thể bị chặn. */
    }
    storageProblem =
      'Hãy chạy app.py và mở địa chỉ máy chủ để sử dụng.' +
      (damagedData !== null ? ' Vào Sao lưu để tải JSON gốc từ trình duyệt này.' : '');
    renderAll();
  } else {
    document.body.inert = true;
    refresh().finally(() => {
      document.body.inert = false;
    });
  }
})();
