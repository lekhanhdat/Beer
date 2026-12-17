'use strict';
// Tồn kho là số dư cuối ngày; cùng ngày tính toàn bộ nhập trước toàn bộ xuất.
globalThis.Inventory = (() => {
  const VERSION = 3;
  const CANS_PER_CASE = 24;
  const MAX_PRODUCTS = 500;
  const MAX_TRANSACTIONS = 100000;
  const fail = message => { throw new Error(message); };
  const dateValid = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01') return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const today = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const quantityValid = (value, zero = false) => Number.isSafeInteger(value) && value >= (zero ? 0 : 1);
  const textValid = (value, max) => typeof value === 'string' && value.length <= max;
  const idValid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
  function add(a, b) {
    const result = a + b;
    if (!Number.isSafeInteger(result)) fail('Số lượng vượt giới hạn tính toán an toàn.');
    return result;
  }
  const packSize = p => p?.packSize ?? CANS_PER_CASE;
  const baseUnit = p => p?.baseUnit ?? 'can';
  const looseLabel = p => baseUnit(p) === 'bottle' ? 'chai' : 'lon';
  const packLabel = p => baseUnit(p) === 'bottle' ? 'két' : 'thùng';
  const packingText = p => `${packSize(p)} ${looseLabel(p)}/${packLabel(p)}`;
  function toUnits(item, product) {
    const result = item.quantity * ((item.unit || 'case') === 'case' ? packSize(product) : 1);
    if (!quantityValid(result, true)) fail('Số lượng vượt giới hạn tính toán an toàn.');
    return result;
  }
  function quantityText(units, product) {
    const negative = units < 0 ? '−' : '';
    const value = Math.abs(units);
    const cases = Math.floor(value / packSize(product)), loose = value % packSize(product);
    const format = n => new Intl.NumberFormat('vi-VN').format(n);
    return negative + [cases ? `${format(cases)} ${packLabel(product)}` : '', loose ? `${format(loose)} ${looseLabel(product)}` : ''].filter(Boolean).join(' ') || `0 ${packLabel(product)}`;
  }
  function quantitySummary(entries) {
    if (!entries.length) return '0 thùng';
    const first = entries[0].product;
    if (entries.every(e => baseUnit(e.product) === baseUnit(first) && packSize(e.product) === packSize(first))) {
      return quantityText(entries.reduce((sum, e) => add(sum, e.quantity), 0), first);
    }
    // Quy cách khác nhau: tổng theo lon/chai, không ép thành thùng 24.
    const totals = new Map();
    for (const e of entries) totals.set(looseLabel(e.product), add(totals.get(looseLabel(e.product)) || 0, e.quantity));
    return [...totals].map(([unit, quantity]) => `${new Intl.NumberFormat('vi-VN').format(quantity)} ${unit}`).join(' · ');
  }
  function itemSummary(data, items) {
    const byId = new Map(data.products.map(p => [p.id, p]));
    return quantitySummary(items.map(item => ({ product: byId.get(item.productId), quantity: toUnits(item, byId.get(item.productId)) })));
  }
  const sortedProducts = products => [...products].sort((a, b) => a.name.localeCompare(b.name, 'vi', { sensitivity: 'base', numeric: true }));
  function validate(input) {
    if (!input || typeof input !== 'object' || ![1, 2, VERSION].includes(input.version) || !Array.isArray(input.products) || !Array.isArray(input.transactions)) {
      fail('File không đúng định dạng sao lưu Kho Bia (phiên bản 1, 2 hoặc 3).');
    }
    if (input.products.length > MAX_PRODUCTS || input.transactions.length > MAX_TRANSACTIONS) fail('Dữ liệu vượt giới hạn 500 loại bia hoặc 100.000 phiếu.');
    const ids = new Set();
    const names = new Set();
    const products = input.products.map(p => {
      if (!p || !idValid(p.id) || ids.has(p.id)) fail('Mã loại bia không hợp lệ hoặc bị trùng.');
      if (!textValid(p.name, 80) || !p.name.trim()) fail('Tên loại bia phải có từ 1 đến 80 ký tự.');
      const name = p.name.trim().normalize('NFC');
      const key = name.toLocaleLowerCase('vi');
      if (names.has(key)) fail(`Tên loại bia “${name}” bị trùng.`);
      if (!quantityValid(p.initialStock, true) || !dateValid(p.initialDate) || typeof p.active !== 'boolean') fail(`Tồn đầu kỳ hoặc ngày bắt đầu của ${name} không hợp lệ.`);
      const packing = input.version < 3 ? { baseUnit: 'can', packSize: CANS_PER_CASE } : { baseUnit: p.baseUnit, packSize: p.packSize };
      if (!['can', 'bottle'].includes(packing.baseUnit) || !quantityValid(packing.packSize)) fail('Quy cách phải chọn lon hoặc chai và số lượng trong thùng/két là số nguyên dương.');
      toUnits({ quantity: p.initialStock }, packing);
      ids.add(p.id); names.add(key);
      return { id: p.id, name, initialStock: p.initialStock, initialDate: p.initialDate, active: p.active, ...packing };
    });
    const byId = new Map(products.map(p => [p.id, p]));
    const transactionIds = new Set();
    const transactions = input.transactions.map(t => {
      if (!t || !idValid(t.id) || transactionIds.has(t.id)) fail('Mã phiếu không hợp lệ hoặc bị trùng.');
      if (!dateValid(t.date) || !['in', 'out'].includes(t.type) || !textValid(t.note, 1000)) fail('Ngày, hình thức hoặc ghi chú của phiếu không hợp lệ.');
      const operator = input.version === 1 ? '' : t.operator;
      if (!textValid(operator, 80)) fail('Tên người thực hiện không hợp lệ (tối đa 80 ký tự).');
      if (t.createdAt !== undefined && (typeof t.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(t.createdAt) || !Number.isFinite(Date.parse(t.createdAt)) || new Date(t.createdAt).toISOString() !== t.createdAt)) fail('Giờ nhập phiếu không hợp lệ.');
      if (!Array.isArray(t.items) || t.items.length < 1 || t.items.length > MAX_PRODUCTS) fail('Mỗi phiếu cần ít nhất một loại bia.');
      transactionIds.add(t.id);
      const itemIds = new Set();
      const items = t.items.map(item => {
        const p = item && byId.get(item.productId);
        if (!p || itemIds.has(item.productId) || !quantityValid(item.quantity)) fail('Loại bia bị trùng, không tồn tại hoặc số lượng không phải số nguyên dương.');
        const unit = input.version === 1 ? 'case' : item.unit;
        if (unit !== 'case' && unit !== p.baseUnit) fail(`Đơn vị của ${p.name} phải là ${packLabel(p)} hoặc ${looseLabel(p)}.`);
        toUnits({ quantity: item.quantity, unit }, p);
        if (t.date < p.initialDate) fail(`Phiếu ${p.name} ngày ${t.date} đứng trước ngày bắt đầu ${p.initialDate}.`);
        itemIds.add(item.productId);
        return { productId: item.productId, quantity: item.quantity, unit };
      });
      return { id: t.id, date: t.date, type: t.type, items, note: t.note.trim(), operator: operator.trim(), ...(t.createdAt !== undefined ? { createdAt: t.createdAt } : {}) };
    });
    const sourceReviews = input.version === 1 ? [] : input.reviews;
    if (!Array.isArray(sourceReviews) || sourceReviews.length > 5000) fail('Danh sách xác nhận không hợp lệ hoặc vượt 5.000 mốc.');
    const reviewIds = new Set();
    const reviews = sourceReviews.map(r => {
      if (!r || !idValid(r.id) || reviewIds.has(r.id) || !dateValid(r.from) || !dateValid(r.to) || r.from > r.to || !textValid(r.reviewer, 80) || !r.reviewer.trim() || !textValid(r.snapshot, 2000000) || typeof r.confirmedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.confirmedAt) || !Number.isFinite(new Date(r.confirmedAt).getTime())) fail('Mốc xác nhận không hợp lệ.');
      reviewIds.add(r.id);
      return { id: r.id, from: r.from, to: r.to, reviewer: r.reviewer.trim(), confirmedAt: r.confirmedAt, snapshot: r.snapshot };
    });
    const data = { version: VERSION, products, transactions, reviews };
    checkTimeline(data);
    periodTotals(data, '1900-01-01', '9999-12-31');
    return data;
  }
  function checkTimeline(data) {
    const byId = new Map(data.products.map(p => [p.id, p]));
    const events = data.products.map(p => ({ date: p.initialDate, rank: 0, productId: p.id, quantity: toUnits({ quantity: p.initialStock }, p) }));
    for (const t of data.transactions) for (const item of t.items) events.push({ date: t.date, rank: t.type === 'in' ? 1 : 2, productId: item.productId, quantity: (t.type === 'in' ? 1 : -1) * toUnits(item, byId.get(item.productId)) });
    events.sort((a, b) => a.date.localeCompare(b.date) || a.rank - b.rank);
    const balances = new Map();
    let total = 0;
    for (const event of events) {
      const balance = add(balances.get(event.productId) || 0, event.quantity);
      if (balance < 0) fail(`Không đủ tồn kho: ${byId.get(event.productId).name} thiếu ${quantityText(-balance, byId.get(event.productId))} vào ngày ${event.date}. Hãy kiểm tra phiếu nhập, xuất và tồn đầu kỳ.`);
      balances.set(event.productId, balance);
      total = add(total, event.quantity);
    }
  }
  function snapshot(data, date) {
    if (!dateValid(date)) fail('Ngày xem tồn kho không hợp lệ.');
    const byId = new Map(data.products.map(p => [p.id, p]));
    const balances = new Map(data.products.map(p => [p.id, p.initialDate <= date ? toUnits({ quantity: p.initialStock }, p) : 0]));
    let incoming = 0, outgoing = 0, incomingCases = 0, outgoingCases = 0;
    const transactions = data.transactions.filter(t => t.date <= date).sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'in' ? 0 : 1) - (b.type === 'in' ? 0 : 1));
    for (const t of transactions) {
      for (const item of t.items) {
        const units = toUnits(item, byId.get(item.productId));
        balances.set(item.productId, add(balances.get(item.productId) || 0, t.type === 'in' ? units : -units));
        if (t.date === date) {
          if (t.type === 'in') { incoming = add(incoming, units); incomingCases += units / packSize(byId.get(item.productId)); }
          else { outgoing = add(outgoing, units); outgoingCases += units / packSize(byId.get(item.productId)); }
        }
      }
    }
    const products = data.products.map(p => ({ ...p, stockUnits: balances.get(p.id), stockCans: balances.get(p.id), stock: balances.get(p.id) / packSize(p) }));
    const totalCans = products.reduce((sum, p) => add(sum, p.stockCans), 0);
    return { products, totalText: quantitySummary(products.map(p => ({ product: p, quantity: p.stockUnits }))), totalCans, total: products.reduce((sum, p) => sum + p.stock, 0), incomingCans: incoming, outgoingCans: outgoing, incoming: incomingCases, outgoing: outgoingCases };
  }
  function periodTotals(data, from, to) {
    if (!dateValid(from) || !dateValid(to) || from > to) fail('Khoảng ngày không hợp lệ.');
    let incomingCans = 0, outgoingCans = 0;
    const byId = new Map(data.products.map(p => [p.id, p]));
    const incoming = new Map(), outgoing = new Map();
    const transactions = filterTransactions(data, { from, to });
    for (const t of transactions) for (const item of t.items) {
      const units = toUnits(item, byId.get(item.productId));
      const totals = t.type === 'in' ? incoming : outgoing;
      totals.set(item.productId, add(totals.get(item.productId) || 0, units));
      if (t.type === 'in') incomingCans = add(incomingCans, units);
      else outgoingCans = add(outgoingCans, units);
    }
    const summary = totals => quantitySummary(data.products.map(p => ({ product: p, quantity: totals.get(p.id) || 0 })));
    return { incomingCans, outgoingCans, incomingText: summary(incoming), outgoingText: summary(outgoing), transactions };
  }
  function updateProduct(data, product) {
    const existing = data.products.find(p => p.id === product.id);
    const used = data.transactions.some(t => t.items.some(item => item.productId === product.id));
    if (existing && used && product.packSize !== existing.packSize) fail('Không thể đổi số lon/chai mỗi thùng/két của loại bia đã có giao dịch. Hãy tạo loại bia mới.');
    const products = existing ? data.products.map(p => p.id === product.id ? product : p) : [...data.products, product];
    // Đổi lon/chai giữ nguyên số lượng; các dòng thùng/két vẫn dùng đơn vị case.
    const transactions = data.transactions.map(t => ({ ...t, items: t.items.map(item => item.productId === product.id && item.unit !== 'case' ? { ...item, unit: product.baseUnit } : item) }));
    return validate({ ...data, products, transactions });
  }
  function undoTransaction(data, entry, now = Date.now()) {
    if (now >= entry.expiresAt) fail('Đã hết 30 giây hoàn tác phiếu.');
    const current = data.transactions.find(t => t.id === entry.transaction.id);
    if (JSON.stringify(current) !== JSON.stringify(entry.transaction)) fail('Phiếu đã thay đổi hoặc bị xóa. Hãy kiểm tra lại lịch sử.');
    const transactions = entry.previous
      ? data.transactions.map(t => t.id === entry.transaction.id ? entry.previous : t)
      : data.transactions.filter(t => t.id !== entry.transaction.id);
    return validate({ ...data, transactions });
  }
  // Lưu nội dung đã xem để phát hiện cả sửa, xóa và bổ sung phiếu lùi ngày.
  function reviewSnapshot(data, from, to) {
    const byId = new Map(data.products.map(p => [p.id, p]));
    // Quy cách mặc định không thêm vào snapshot để giữ hiệu lực mốc cũ.
    const packing = p => baseUnit(p) === 'can' && packSize(p) === CANS_PER_CASE ? {} : { baseUnit: baseUnit(p), packSize: packSize(p) };
    return JSON.stringify(filterTransactions(data, { from, to }).sort((a, b) => a.id.localeCompare(b.id)).map(t => ({ id: t.id, date: t.date, type: t.type, operator: t.operator || '', note: t.note, ...(t.createdAt ? { createdAt: t.createdAt } : {}), items: t.items.map(i => ({ productId: i.productId, name: byId.get(i.productId).name, quantity: i.quantity, unit: i.unit || 'case', ...packing(byId.get(i.productId)) })).sort((a, b) => a.productId.localeCompare(b.productId)) })));
  }
  function reviewStatuses(data) {
    return (data.reviews || []).map(r => ({ ...r, valid: r.snapshot === reviewSnapshot(data, r.from, r.to) })).sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt) || b.id.localeCompare(a.id));
  }
  function reviewFor(transaction, reviews) { return reviews.find(r => r.valid && r.from <= transaction.date && r.to >= transaction.date); }
  function filterTransactions(data, filters = {}) {
    return data.transactions.filter(t => (!filters.from || t.date >= filters.from) && (!filters.to || t.date <= filters.to) && (!filters.type || t.type === filters.type) && (!filters.productId || t.items.some(i => i.productId === filters.productId))).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  // Chặn công thức từ trường văn bản khi mở CSV trong Excel.
  function csvCell(value, isText = false) {
    let text = String(value);
    if (isText && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  function csv(data, filters = {}) {
    const byId = new Map(data.products.map(p => [p.id, p]));
    const reviews = reviewStatuses(data);
    const rows = [['Ngày giao dịch', 'Loại bia', 'Số lượng nhập', 'Số lượng xuất', 'Ghi chú', 'Mã phiếu', 'Đơn vị', 'Người thực hiện', 'Quy đổi (lon/chai)', 'Người xác nhận', 'Khoảng ngày xác nhận', 'Giờ nhập phiếu (UTC)', 'Đơn vị lẻ', 'Số lon/chai mỗi thùng/két'].map(v => csvCell(v)).join(',')];
    for (const t of filterTransactions(data, filters)) for (const item of t.items) {
      if (filters.productId && item.productId !== filters.productId) continue;
      const review = reviewFor(t, reviews);
      const p = byId.get(item.productId);
      rows.push([csvCell(t.date), csvCell(p.name, true), csvCell(t.type === 'in' ? item.quantity : 0), csvCell(t.type === 'out' ? item.quantity : 0), csvCell(t.note, true), csvCell(t.id, true), csvCell((item.unit || 'case') === 'case' ? packLabel(p) : looseLabel(p)), csvCell(t.operator || '', true), csvCell(toUnits(item, p)), csvCell(review?.reviewer || '', true), csvCell(review ? `${review.from} - ${review.to}` : ''), csvCell(t.createdAt || ''), csvCell(looseLabel(p)), csvCell(packSize(p))].join(','));
    }
    return '\uFEFF' + rows.join('\r\n');
  }
  const empty = () => ({ version: VERSION, products: [], transactions: [], reviews: [] });
  return { VERSION, CANS_PER_CASE, today, dateValid, quantityValid, toUnits, toCans: toUnits, packSize, baseUnit, looseLabel, packLabel, packingText, quantityText, quantitySummary, itemSummary, sortedProducts, validate, snapshot, periodTotals, updateProduct, undoTransaction, reviewSnapshot, reviewStatuses, reviewFor, filterTransactions, csv, empty };
})();
