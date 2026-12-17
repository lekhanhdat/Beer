const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const core = readFileSync(resolve(__dirname, '../static/inventory.js'), 'utf8');
const sandbox = { Date, Map, Set };
vm.createContext(sandbox);
vm.runInContext(core, sandbox);
const I = sandbox.Inventory;
const product = (id, initialStock = 0) => ({ id, name: id, initialStock, initialDate: '2026-11-01', active: true });
const tx = (id, date, type, productId, quantity) => ({ id, date, type, items: [{ productId, quantity }], note: '' });
const fixture = () => ({ version: 1, products: [product('Tiger'), product('Heineken', 3)], transactions: [tx('a', '2026-11-12', 'in', 'Tiger', 10), { id: 'b', date: '2026-11-13', type: 'out', items: [{ productId: 'Tiger', quantity: 5 }, { productId: 'Heineken', quantity: 3 }], note: '' }, tx('c', '2026-11-15', 'in', 'Tiger', 14)] });

test('Ví dụ thực tế: tồn Tiger 10 → 5 → 19, Heineken 0; thống kê đúng ngày', () => {
  const data = I.validate(fixture());
  assert.equal(I.snapshot(data, '2026-11-12').products[0].stock, 10);
  const day13 = I.snapshot(data, '2026-11-13');
  assert.equal(day13.products[0].stock, 5);
  assert.equal(day13.products[1].stock, 0);
  assert.equal(day13.outgoing, 8);
  assert.equal(I.snapshot(data, '2026-11-15').total, 19);
  assert.equal(I.snapshot(data, '2026-11-15').incoming, 14);
});
test('Chặn xuất vượt tồn, kể cả xuất lùi ngày trước phiếu nhập', () => {
  const data = fixture();
  data.transactions.push(tx('d', '2026-11-14', 'out', 'Tiger', 6));
  assert.throws(() => I.validate(data), /Tiger thiếu 1/);
  data.transactions.pop();
  data.transactions.push(tx('e', '2026-11-11', 'out', 'Tiger', 1));
  assert.throws(() => I.validate(data), /2026-11-11/);
});
test('Chặn sửa/xóa phiếu nhập cũ làm tồn âm về sau; xóa xuất tính lại đúng', () => {
  const data = fixture();
  data.transactions[0].items[0].quantity = 4;
  assert.throws(() => I.validate(data), /thiếu 1/);
  data.transactions.shift();
  assert.throws(() => I.validate(data), /thiếu 5/);
  const other = fixture();
  other.transactions.splice(1, 1);
  assert.equal(I.snapshot(I.validate(other), '2026-11-15').total, 27);
});
test('Một phiếu nhiều loại được kiểm tra toàn bộ; cấm trùng loại trong cùng phiếu', () => {
  const data = fixture();
  data.transactions[1].items[1].quantity = 4;
  assert.throws(() => I.validate(data), /Heineken thiếu 1/);
  assert.equal(fixture().transactions[1].items[1].quantity, 3);
  data.transactions[1].items[1] = { productId: 'Tiger', quantity: 1 };
  assert.throws(() => I.validate(data), /bị trùng/);
});
test('Tồn đầu kỳ có ngày hiệu lực; cấm giao dịch trước ngày bắt đầu', () => {
  const data = I.validate(fixture());
  assert.equal(I.snapshot(data, '2026-10-31').total, 0);
  assert.equal(I.snapshot(data, '2026-11-01').total, 3);
  data.products[0].initialDate = '2026-11-13';
  assert.throws(() => I.validate(data), /đứng trước/);
});
test('Cùng ngày nhập trước xuất, bất kể thứ tự lưu phiếu; phiếu tương lai không tính sớm', () => {
  const data = { version: 1, products: [product('Tiger')], transactions: [tx('out', '2026-11-12', 'out', 'Tiger', 5), tx('in', '2026-11-12', 'in', 'Tiger', 10)] };
  assert.equal(I.snapshot(I.validate(data), '2026-11-12').total, 5);
  assert.equal(I.snapshot(data, '2026-11-11').total, 0);
});
test('Loại ngừng dùng vẫn giữ lịch sử và tồn kho', () => {
  const data = fixture(); data.products[0].active = false;
  assert.equal(I.snapshot(I.validate(data), '2026-11-15').total, 19);
});
test('Lọc khoảng ngày, loại bia và hình thức; CSV xuất đúng các dòng đã lọc', () => {
  const data = I.validate(fixture());
  const filters = { from: '2026-11-13', to: '2026-11-13', type: 'out', productId: 'Tiger' };
  assert.equal(I.filterTransactions(data, filters).length, 1);
  const csv = I.csv(data, filters);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.equal(csv.split('\r\n').length, 2);
  assert.ok(csv.includes('"Tiger","0","5"'));
  assert.ok(!csv.includes('Heineken'));
});
test('CSV bảo toàn dấu tiếng Việt, dấu nháy, xuống dòng và chặn công thức', () => {
  const data = fixture(); data.transactions[0].note = '=HYPERLINK("bad")\nGhi chú';
  const csv = I.csv(I.validate(data));
  assert.ok(csv.includes("\"'=HYPERLINK(\"\"bad\"\")\nGhi chú\""));
});
test('Khôi phục JSON round trip; dữ liệu lạ không được giữ lại', () => {
  const data = fixture(); data.secret = 'extra';
  const clean = I.validate(JSON.parse(JSON.stringify(data)));
  assert.equal(clean.secret, undefined);
  assert.equal(JSON.stringify(clean), JSON.stringify(I.validate(fixture())));
});
test('Từ chối dữ liệu sai định dạng, ngày sai, mã trùng, số âm/lẻ và tràn số', () => {
  for (const value of [null, {}, { version: 99, products: [], transactions: [] }]) assert.throws(() => I.validate(value));
  for (const value of [-1, 0, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const data = fixture(); data.transactions[0].items[0].quantity = value;
    assert.throws(() => I.validate(data));
  }
  assert.equal(I.dateValid('2026-02-30'), false);
  assert.equal(I.dateValid('2024-02-29'), true);
  const data = fixture(); data.products.push(product('Tiger'));
  assert.throws(() => I.validate(data), /bị trùng/);
  const overflow = { version: 1, products: [product('A', Number.MAX_SAFE_INTEGER), product('B', 1)], transactions: [] };
  assert.throws(() => I.validate(overflow), /giới hạn/);
});
test('Đổi tồn đầu kỳ cũng phải kiểm tra toàn bộ lịch sử', () => {
  const data = fixture(); data.products[1].initialStock = 2;
  assert.throws(() => I.validate(data), /Heineken thiếu 1/);
});
test('Tồn gần giới hạn an toàn không phụ thuộc thứ tự lưu phiếu', () => {
  const max = Math.floor(Number.MAX_SAFE_INTEGER / 24);
  const data = { version: 1, products: [product('Tiger', max)], transactions: [tx('in', '2026-11-03', 'in', 'Tiger', max), tx('out', '2026-11-02', 'out', 'Tiger', max)] };
  assert.equal(I.snapshot(I.validate(data), '2026-11-03').total, max);
});
test('Chuyển dữ liệu v1 sang v3 một lần, giữ nguyên tồn và phiếu cũ', () => {
  const migrated = I.validate(fixture());
  assert.equal(migrated.version, 3);
  assert.equal(migrated.products[0].baseUnit, 'can');
  assert.equal(migrated.products[0].packSize, 24);
  assert.equal(migrated.transactions[0].items[0].unit, 'case');
  assert.equal(migrated.transactions[0].operator, '');
  assert.equal(migrated.reviews.length, 0);
  assert.equal(I.snapshot(migrated, '2026-11-15').totalCans, 19 * 24);
  assert.equal(JSON.stringify(migrated), JSON.stringify(I.validate(migrated)));
});
function cansFixture() {
  return { version: 2, products: [product('Tiger', 1)], transactions: [{ ...tx('loose', '2026-11-12', 'out', 'Tiger', 10), operator: 'Minh', items: [{ productId: 'Tiger', quantity: 10, unit: 'can' }] }], reviews: [] };
}
test('Xuất 10 lon từ 1 thùng còn đúng 14 lon, không có sai số', () => {
  const data = I.validate(cansFixture());
  assert.equal(I.snapshot(data, '2026-11-12').totalCans, 14);
  assert.equal(I.quantityText(14), '14 lon');
  assert.equal(I.quantityText(38), '1 thùng 14 lon');
  assert.equal(I.quantityText(0), '0 thùng');
});
test('Xuất từng lon 24 lần hết chính xác 1 thùng; lon thứ 25 bị chặn', () => {
  const data = cansFixture();
  data.transactions = Array.from({ length: 24 }, (_, n) => ({ ...data.transactions[0], id: 'can-' + n, items: [{ productId: 'Tiger', quantity: 1, unit: 'can' }] }));
  assert.equal(I.snapshot(I.validate(data), '2026-11-12').totalCans, 0);
  data.transactions.push({ ...data.transactions[0], id: 'too-many' });
  assert.throws(() => I.validate(data), /thiếu 1 lon/);
});
test('Sửa/xóa phiếu có lon vẫn kiểm tra tồn tất cả ngày', () => {
  const data = cansFixture();
  data.transactions[0].items[0].quantity = 25;
  assert.throws(() => I.validate(data), /thiếu 1 lon/);
  data.transactions.push({ ...data.transactions[0], id: 'later-in', date: '2026-11-13', type: 'in', items: [{ productId: 'Tiger', quantity: 1, unit: 'case' }] });
  assert.throws(() => I.validate(data), /2026-11-12/);
  data.transactions[0].items[0].quantity = 10;
  data.products[0].initialStock = 0;
  assert.throws(() => I.validate(data), /thiếu 10 lon/);
});
test('Lũy kế tháng từ ngày 1 đến ngày chọn, không tính đầu kỳ, tháng trước hoặc ngày sau', () => {
  const data = cansFixture(); data.products[0].initialStock = 10; data.products[0].initialDate = '2026-10-01';
  data.transactions.push({ ...data.transactions[0], id: 'prior', date: '2026-10-31', type: 'in', items: [{ productId: 'Tiger', quantity: 2, unit: 'case' }] });
  data.transactions.push({ ...data.transactions[0], id: 'month-in', date: '2026-11-01', type: 'in', items: [{ productId: 'Tiger', quantity: 3, unit: 'case' }] });
  data.transactions.push({ ...data.transactions[0], id: 'after', date: '2026-11-16', type: 'in', items: [{ productId: 'Tiger', quantity: 9, unit: 'case' }] });
  const month = I.periodTotals(I.validate(data), '2026-11-01', '2026-11-15');
  assert.equal(month.incomingCans, 72); assert.equal(month.outgoingCans, 10);
  assert.equal(month.transactions.length, 2);
});
function reviewedFixture() {
  const data = I.validate(cansFixture());
  data.reviews.push({ id: 'review', from: '2026-11-11', to: '2026-11-12', reviewer: 'Quản lý Hương', confirmedAt: '2026-11-13T12:00:00.000Z', snapshot: I.reviewSnapshot(data, '2026-11-11', '2026-11-12') });
  return data;
}
test('Xác nhận nhiều ngày ghi tên quản lý; giữ qua sao lưu/khôi phục', () => {
  const data = I.validate(JSON.parse(JSON.stringify(reviewedFixture())));
  const statuses = I.reviewStatuses(data);
  assert.equal(statuses[0].valid, true);
  assert.equal(I.reviewFor(data.transactions[0], statuses).reviewer, 'Quản lý Hương');
});
test('Sửa số lượng, đơn vị, tên người, ghi chú, tên bia hoặc xóa phiếu làm mốc cần xem lại', () => {
  const changes = [d => d.transactions[0].items[0].quantity++, d => { d.transactions[0].items[0].unit = 'case'; d.products[0].initialStock = 100; }, d => d.transactions[0].operator = 'Người khác', d => d.transactions[0].note = 'Sửa ghi chú', d => d.products[0].name = 'Tiger Crystal', d => d.transactions.splice(0)];
  for (const change of changes) {
    const data = reviewedFixture(); change(data);
    assert.equal(I.reviewStatuses(I.validate(data))[0].valid, false);
  }
});
test('Bổ sung phiếu lùi ngày làm mất hiệu lực mốc; phiếu ngoài khoảng không ảnh hưởng', () => {
  const data = reviewedFixture();
  data.transactions.push({ ...data.transactions[0], id: 'new', date: '2026-11-11', type: 'in' });
  assert.equal(I.reviewStatuses(I.validate(data))[0].valid, false);
  data.transactions[1].date = '2026-11-13';
  assert.equal(I.reviewStatuses(I.validate(data))[0].valid, true);
});
test('CSV ghi đúng số lượng, đơn vị lon, người thực hiện và quản lý xác nhận', () => {
  const csv = I.csv(reviewedFixture());
  assert.ok(csv.includes('"Tiger","0","10"'));
  assert.ok(csv.includes('"lon","Minh","10","Quản lý Hương"'));
});
test('Từ chối đơn vị lạ, tên quá dài và mốc xác nhận sai', () => {
  const data = cansFixture(); data.transactions[0].items[0].unit = 'bottle';
  assert.throws(() => I.validate(data), /Đơn vị/);
  const other = cansFixture(); other.transactions[0].operator = 'x'.repeat(81);
  assert.throws(() => I.validate(other), /Tên người/);
  const review = reviewedFixture(); review.reviews[0].from = '2026-11-14';
  assert.throws(() => I.validate(review), /Mốc xác nhận/);
});

test('Danh mục ABC dùng thứ tự tiếng Việt, số tự nhiên và giữ nguyên dữ liệu gốc', () => {
  const products = ['Tiger', 'Đại Việt', 'bia 10', 'Bia 2', '333', 'Heineken'].map(name => ({ name }));
  assert.equal(I.sortedProducts(products).map(p => p.name).join('|'), '333|Bia 2|bia 10|Đại Việt|Heineken|Tiger');
  assert.equal(products[0].name, 'Tiger');
});

test('Giờ nhập phiếu giữ qua JSON và CSV; phiếu cũ không tự gán giờ', () => {
  const data = I.validate(cansFixture());
  data.transactions[0].createdAt = '2026-11-30T03:04:05.000Z';
  const restored = I.validate(JSON.parse(JSON.stringify(data)));
  assert.equal(restored.transactions[0].createdAt, data.transactions[0].createdAt);
  assert.ok(I.csv(restored).includes('"Giờ nhập phiếu (UTC)"'));
  assert.ok(I.csv(restored).includes('"2026-11-30T03:04:05.000Z"'));
  assert.equal(Object.hasOwn(I.validate(fixture()).transactions[0], 'createdAt'), false);
  for (const value of [null, 123, '', '10:30', '2026-02-30T00:00:00.000Z', '<script>']) {
    data.transactions[0].createdAt = value;
    assert.throws(() => I.validate(data), /Giờ nhập phiếu/);
  }
});

test('Phiếu cùng ngày xếp giờ nhập mới nhất trước, không làm thay đổi tồn theo ngày', () => {
  const data = I.validate(fixture());
  data.transactions[2].date = data.transactions[0].date;
  data.transactions[0].createdAt = '2026-11-30T03:00:00.000Z';
  data.transactions[2].createdAt = '2026-11-30T04:00:00.000Z';
  assert.equal(I.filterTransactions(data, { to: '2026-11-12' }).map(t => t.id).join(','), 'c,a');
  assert.equal(I.snapshot(I.validate(data), '2026-11-12').total, 27);
});

test('Mốc xác nhận cũ giữ hiệu lực; thay giờ của phiếu đã có giờ cần xem lại', () => {
  const old = reviewedFixture();
  assert.equal(I.reviewStatuses(I.validate(JSON.parse(JSON.stringify(old))))[0].valid, true);
  old.transactions[0].createdAt = '2026-11-30T03:00:00.000Z';
  old.reviews[0].snapshot = I.reviewSnapshot(old, old.reviews[0].from, old.reviews[0].to);
  old.transactions[0].createdAt = '2026-11-30T04:00:00.000Z';
  assert.equal(I.reviewStatuses(I.validate(old))[0].valid, false);
});

function packingFixture(baseUnit = 'bottle', packSize = 28) {
  return { version: 3, reviews: [], products: [{ ...product('Bia', 1), baseUnit, packSize }], transactions: [{ ...tx('out', '2026-11-12', 'out', 'Bia', 2), operator: 'Minh', items: [{ productId: 'Bia', quantity: 2, unit: baseUnit }] }] };
}

test('Đổi lon/chai sau giao dịch giữ nguyên số lượng, quy cách, giờ phiếu và kiểm tra lại mốc xác nhận', () => {
  for (const unit of ['can', 'bottle']) {
    const data = I.validate(packingFixture(unit));
    data.transactions[0].createdAt = '2026-11-12T03:00:00.000Z';
    data.transactions.unshift({ ...data.transactions[0], id: 'in', type: 'in', items: [{ productId: 'Bia', quantity: 2, unit: 'case' }] });
    data.reviews.push({ id: 'review', from: '2026-11-12', to: '2026-11-12', reviewer: 'Minh', confirmedAt: '2026-11-13T00:00:00.000Z', snapshot: I.reviewSnapshot(data, '2026-11-12', '2026-11-12') });
    const original = JSON.stringify(data);
    const converted = I.updateProduct(data, { ...data.products[0], baseUnit: unit === 'can' ? 'bottle' : 'can' });
    assert.equal(I.snapshot(converted, '2026-11-12').totalCans, 82);
    assert.equal(converted.transactions[0].items[0].unit, 'case');
    assert.equal(converted.transactions[1].items[0].unit, converted.products[0].baseUnit);
    assert.equal(converted.transactions[1].items[0].quantity, 2);
    assert.equal(converted.transactions[1].createdAt, data.transactions[1].createdAt);
    assert.equal(I.reviewStatuses(converted)[0].valid, false);
    assert.equal(JSON.stringify(data), original);
    assert.equal(JSON.stringify(I.updateProduct(converted, data.products[0])), original);
    assert.equal(JSON.stringify(I.validate(JSON.parse(JSON.stringify(converted)))), JSON.stringify(converted));
  }
});

test('Chỉ cho đổi số lon/chai mỗi thùng/két trước giao dịch; không đổi đơn vị bia khác', () => {
  const data = I.validate(packingFixture());
  data.products.push({ ...product('Other', 1), baseUnit: 'can', packSize: 24 });
  data.transactions[0].items.push({ productId: 'Other', quantity: 3, unit: 'can' });
  const converted = I.updateProduct(data, { ...data.products[0], baseUnit: 'can' });
  assert.equal(converted.transactions[0].items[1].unit, 'can');
  assert.throws(() => I.updateProduct(data, { ...data.products[0], packSize: 24 }));
  assert.throws(() => I.updateProduct(data, { ...data.products[0], baseUnit: 'cup' }));
  assert.equal(I.updateProduct({ ...data, transactions: [] }, { ...data.products[1], packSize: 28 }).products[1].packSize, 28);
});

test('Undo phiếu mới trong 30 giây chỉ bỏ phiếu đó, giữ các thay đổi khác', () => {
  const data = I.validate(packingFixture());
  const entry = { transaction: data.transactions[0], previous: null, expiresAt: 30000 };
  const original = JSON.stringify(data);
  data.products[0].name = 'Tên mới';
  data.transactions.push({ ...data.transactions[0], id: 'other', items: [{ productId: 'Bia', quantity: 1, unit: 'bottle' }] });
  const undone = I.undoTransaction(data, entry, 29999);
  assert.equal(undone.transactions.length, 1);
  assert.equal(undone.transactions[0].id, 'other');
  assert.equal(undone.products[0].name, 'Tên mới');
  assert.equal(I.snapshot(undone, '2026-11-12').totalCans, 27);
  assert.throws(() => I.undoTransaction(data, entry, 30000), /30/);
  assert.throws(() => I.undoTransaction(data, entry, 30001), /30/);
  assert.equal(JSON.parse(original).transactions.length, 1);
});

test('Undo sửa phiếu khôi phục nội dung, đơn vị, ngày và giờ tạo trước đó', () => {
  const data = I.validate(packingFixture());
  const previous = data.transactions[0];
  previous.createdAt = '2026-11-12T03:00:00.000Z';
  const transaction = { ...previous, date: '2026-11-13', note: 'Sửa', operator: 'Khác', items: [{ productId: 'Bia', quantity: 1, unit: 'case' }] };
  data.transactions[0] = transaction;
  const undone = I.undoTransaction(data, { transaction, previous, expiresAt: 30000 }, 1000);
  assert.equal(JSON.stringify(undone.transactions[0]), JSON.stringify(previous));
  assert.equal(I.snapshot(undone, '2026-11-12').totalCans, 26);
});

test('Undo từ chối phiếu đã sửa/xóa và thao tác gây âm tồn ở ngày sau', () => {
  const data = I.validate(packingFixture());
  const entry = { transaction: data.transactions[0], expiresAt: 30000 };
  assert.throws(() => I.undoTransaction({ ...data, transactions: [] }, entry, 1000));
  assert.throws(() => I.undoTransaction({ ...data, transactions: [{ ...entry.transaction, note: 'Tab khác' }] }, entry, 1000));
  const incoming = { ...entry.transaction, id: 'in', type: 'in', items: [{ productId: 'Bia', quantity: 1, unit: 'case' }] };
  data.products[0].initialStock = 0;
  data.transactions.unshift(incoming);
  const before = JSON.stringify(data);
  assert.throws(() => I.undoTransaction(data, { transaction: incoming, expiresAt: 30000 }, 1000), /2026-11-12/);
  assert.equal(JSON.stringify(data), before);
});

test('Đã bán lũy kế tách lon/chai, gồm tháng trước và bia ngừng dùng, không tính nhập/tồn đầu/tương lai', () => {
  const data = I.validate(packingFixture());
  data.products[0].active = false;
  data.products.push({ ...product('Lon', 3), baseUnit: 'can', packSize: 24 });
  data.transactions.push(
    { ...tx('prior', '2026-11-01', 'out', 'Lon', 1), operator: 'Minh', items: [{ productId: 'Lon', quantity: 1, unit: 'case' }] },
    { ...tx('future', '2026-12-01', 'out', 'Lon', 2), operator: 'Minh', items: [{ productId: 'Lon', quantity: 2, unit: 'can' }] },
    { ...tx('in', '2026-11-02', 'in', 'Lon', 1), operator: 'Minh', items: [{ productId: 'Lon', quantity: 1, unit: 'case' }] }
  );
  const clean = I.validate(data);
  assert.equal(I.periodTotals(clean, '1900-01-01', '2026-11-12').outgoingText, '2 chai · 24 lon');
  assert.equal(I.periodTotals(clean, '1900-01-01', '2026-10-31').outgoingCans, 0);
  assert.equal(I.periodTotals(clean, '1900-01-01', '2026-12-01').outgoingText, '2 chai · 26 lon');
});

test('24/28 lon/chai: xuất lẻ tính theo quy cách từng loại, 28 trừ 2 còn 26', () => {
  for (const baseUnit of ['can', 'bottle']) for (const packSize of [24, 28]) {
    const data = I.validate(packingFixture(baseUnit, packSize));
    const p = I.snapshot(data, '2026-11-12').products[0];
    assert.equal(p.stockUnits, packSize - 2);
    assert.equal(I.quantityText(p.stockUnits, p), `${packSize - 2} ${baseUnit === 'can' ? 'lon' : 'chai'}`);
    assert.equal(I.snapshot(data, '2026-11-12').totalText, I.quantityText(packSize - 2, p));
    assert.equal(I.toUnits({ quantity: 2, unit: 'case' }, p), packSize * 2);
  }
});

test('Xuất lẻ 28 lần hết két; chai thứ 29 bị chặn, tính đúng khi nhập thêm', () => {
  const data = packingFixture();
  data.transactions = Array.from({ length: 28 }, (_, n) => ({ ...data.transactions[0], id: `out-${n}`, items: [{ productId: 'Bia', quantity: 1, unit: 'bottle' }] }));
  assert.equal(I.snapshot(I.validate(data), '2026-11-12').totalText, '0 két');
  data.transactions.push({ ...data.transactions[0], id: 'excess' });
  assert.throws(() => I.validate(data), /thiếu 1 chai/);
  data.transactions.push({ ...data.transactions[0], id: 'in', type: 'in', items: [{ productId: 'Bia', quantity: 1, unit: 'case' }] });
  assert.equal(I.snapshot(I.validate(data), '2026-11-12').totalText, '27 chai');
});

test('Nhập thùng/két và xuất lẻ, sửa/xóa phiếu vẫn kiểm tra lịch sử tồn', () => {
  const data = packingFixture();
  data.products[0].initialStock = 0;
  data.transactions.unshift({ ...data.transactions[0], id: 'in', date: '2026-11-11', type: 'in', items: [{ productId: 'Bia', quantity: 2, unit: 'case' }] });
  const clean = I.validate(data);
  assert.equal(I.snapshot(clean, '2026-11-12').totalText, '1 két 26 chai');
  assert.equal(I.snapshot(clean, '2026-11-11').incoming, 2);
  assert.equal(I.periodTotals(clean, '2026-11-01', '2026-11-12').incomingText, '2 két');
  assert.equal(I.periodTotals(clean, '2026-11-01', '2026-11-12').outgoingText, '2 chai');
  assert.equal(I.snapshot(I.validate(data), '2026-11-10').totalText, '0 két');
  data.transactions[1].items[0].quantity = 30;
  data.transactions[0].items[0].quantity = 1;
  assert.throws(() => I.validate(data), /thiếu 2 chai/);
  data.transactions.shift();
  assert.throws(() => I.validate(data), /thiếu 1 két 2 chai/);
});

test('Kho hỗn hợp tách lon/chai, không quy đổi về thùng 24; lũy kế tháng đúng', () => {
  const data = packingFixture();
  data.products.push({ ...product('Lon28', 1), baseUnit: 'can', packSize: 28 }, { ...product('Lon24', 1), baseUnit: 'can', packSize: 24 });
  const clean = I.validate(data);
  assert.equal(I.snapshot(clean, '2026-11-12').totalText, '26 chai · 52 lon');
  const totals = I.periodTotals(clean, '2026-11-01', '2026-11-12');
  assert.equal(totals.outgoingText, '2 chai · 0 lon');
  assert.equal(I.itemSummary(clean, clean.transactions[0].items), '2 chai');
  assert.equal(I.quantitySummary([{ product: clean.products[1], quantity: 26 }, { product: clean.products[2], quantity: 22 }]), '48 lon');
});

test('Quy cách tùy chỉnh và đơn vị chai giữ chính xác qua JSON/CSV v3', () => {
  const data = I.validate(JSON.parse(JSON.stringify(I.validate(packingFixture()))));
  assert.equal(data.version, 3);
  assert.equal(data.products[0].packSize, 28);
  assert.equal(data.products[0].baseUnit, 'bottle');
  assert.equal(data.transactions[0].items[0].unit, 'bottle');
  const csv = I.csv(data);
  assert.ok(csv.includes('"chai","Minh","2"'));
  assert.ok(csv.includes('"chai","28"'));
  data.transactions[0].items[0] = { productId: 'Bia', quantity: 1, unit: 'case' };
  assert.ok(I.csv(data).includes('"két","Minh","28"'));
});

test('Từ chối quy cách sai, lon/chai không khớp và quy đổi tràn số', () => {
  for (const size of [0, -1, 1.5, null, '28', Number.MAX_SAFE_INTEGER + 1]) {
    const data = packingFixture(); data.products[0].packSize = size;
    assert.throws(() => I.validate(data), /Quy cách/);
  }
  for (const baseUnit of ['cup', '', null]) {
    const data = packingFixture(); data.products[0].baseUnit = baseUnit;
    assert.throws(() => I.validate(data), /Quy cách/);
  }
  const mismatch = packingFixture(); mismatch.transactions[0].items[0].unit = 'can';
  assert.throws(() => I.validate(mismatch), /Đơn vị/);
  const overflow = packingFixture(); overflow.products[0].initialStock = Number.MAX_SAFE_INTEGER;
  assert.throws(() => I.validate(overflow), /giới hạn/);
});

test('Khôi phục v2 giữ 24 lon, không đổi mốc xác nhận; quy cách mới được ghi vào mốc', () => {
  const old = reviewedFixture();
  const snapshot = old.reviews[0].snapshot;
  const migrated = I.validate({ ...old, version: 2 });
  assert.equal(migrated.products[0].packSize, 24);
  assert.equal(migrated.products[0].baseUnit, 'can');
  assert.equal(I.reviewSnapshot(migrated, '2026-11-11', '2026-11-12'), snapshot);
  assert.equal(I.reviewStatuses(migrated)[0].valid, true);
  const custom = I.validate(packingFixture());
  const reviewed = I.reviewSnapshot(custom, '2026-11-11', '2026-11-12');
  assert.ok(reviewed.includes('"baseUnit":"bottle","packSize":28'));
  custom.products[0].packSize = 24;
  assert.notEqual(I.reviewSnapshot(custom, '2026-11-11', '2026-11-12'), reviewed);
});
