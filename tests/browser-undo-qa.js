module.exports = async (page, { url, read, load, ready, reload, click }) => {
  const checks = [], errors = [];
  const check = (ok, name) => { if (!ok) throw new Error(name); checks.push(name); };
  page.on('pageerror', error => errors.push(error.message));
  const transaction = (id, date, productId, quantity, unit) => ({ id, date, type: 'out', operator: 'Minh', note: '', items: [{ productId, quantity, unit }] });
  const seed = {
    version: 3, reviews: [],
    products: [
      { id: 'can', name: 'Bia lon', initialStock: 4, initialDate: '2026-11-01', active: true, baseUnit: 'can', packSize: 24 },
      { id: 'bottle', name: 'Bia chai', initialStock: 2, initialDate: '2026-11-01', active: true, baseUnit: 'bottle', packSize: 28 }
    ],
    transactions: [transaction('prior', '2026-11-15', 'can', 1, 'case'), transaction('current', '2026-12-01', 'bottle', 2, 'bottle'), transaction('future', '2026-12-18', 'can', 2, 'can')]
  };
  const save = async (type, quantity, unit = 'can') => {
    await page.locator('[data-page=overview]').click();
    await page.locator(`[data-type=${type}]`).click();
    await page.locator('#transaction-date').fill('2026-12-17');
    await page.locator('#transaction-operator').fill('Minh');
    await page.locator('.item-product').selectOption('can');
    await page.locator('.item-unit').selectOption(unit);
    await page.locator('.item-quantity').fill(String(quantity));
    await click(page, '#save-transaction');
    return (await read()).transactions.at(-1);
  };
  await load(seed);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.clock.install({ time: new Date('2026-12-17T01:00:00.000Z') });
  await page.clock.pauseAt(new Date('2026-12-17T01:00:01.000Z'));
  await page.locator('#snapshot-date').fill('2026-12-17');
  await page.locator('#snapshot-date').dispatchEvent('change');
  check(await page.locator('#total-sold').textContent() === '24 lon · 2 chai', 'Đã bán gồm tháng trước, bỏ phiếu tương lai');
  check(await page.locator('#monthly-out').textContent() === '0 lon · 2 chai', 'Xuất tháng vẫn độc lập với đã bán lũy kế');
  await page.locator('#snapshot-date').fill('2026-11-14'); await page.locator('#snapshot-date').dispatchEvent('change');
  check(await page.locator('#total-sold').textContent() === '0 lon · 0 chai', 'Card đã bán đổi theo ngày xem');
  await page.locator('#snapshot-date').fill('2026-12-17'); await page.locator('#snapshot-date').dispatchEvent('change');

  const outgoing = await save('out', 3);
  check(await page.locator('[data-undo-transaction]').count() === 1, 'Lưu phiếu xuất hiện Undo');
  check(await page.locator('#total-sold').textContent() === '27 lon · 2 chai', 'Đã bán cập nhật khi lưu xuất');
  await click(page, `[data-undo-transaction="${outgoing.id}"]`);
  check((await read()).transactions.length === 3 && await page.locator('#total-sold').textContent() === '24 lon · 2 chai', 'Undo phiếu mới cập nhật kho, lịch sử và đã bán');

  await page.setViewportSize({ width: 320, height: 800 });
  const incoming = await save('in', 5);
  const dependent = await save('out', 75);
  check(await page.locator('[data-undo-transaction]').count() === 2, 'Nhiều phiếu có Undo riêng trong 30 giây');
  await click(page, `[data-undo-transaction="${incoming.id}"]`);
  check((await read()).transactions.length === 5 && (await page.locator('#toast').textContent()).includes('Không đủ tồn kho'), 'Chặn Undo phiếu nhập khi gây âm tồn');
  await click(page, `[data-undo-transaction="${dependent.id}"]`);
  await click(page, `[data-undo-transaction="${incoming.id}"]`);
  check((await read()).transactions.length === 3, 'Undo phiếu phụ thuộc trước rồi Undo nhập thành công');
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.locator('[data-page=history]').click();
  await page.locator('[data-edit-transaction=current]').click();
  await page.locator('.item-quantity').fill('4'); await click(page, '#save-transaction');
  check(await page.locator('#total-sold').textContent() === '24 lon · 4 chai', 'Sửa phiếu cập nhật số đã bán');
  await click(page, '[data-undo-transaction=current]');
  check((await read()).transactions.find(t => t.id === 'current').items[0].quantity === 2, 'Undo sửa phiếu khôi phục số lượng cũ');

  const expiring = await save('in', 1);
  await page.clock.runFor(29999);
  check(await page.locator(`[data-undo-transaction="${expiring.id}"]`).count() === 1, 'Undo còn hiệu lực trước 30 giây');
  await page.clock.runFor(1);
  check(await page.locator('[data-undo-transaction]').count() === 0 && (await read()).transactions.length === 4, 'Hết đúng 30 giây ẩn Undo, phiếu vẫn được lưu');

  await page.locator('[data-page=catalog]').click();
  await page.locator('[data-edit-product=bottle]').click();
  check(await page.locator('#product-base-unit').isEnabled() && await page.locator('#product-pack-size').isDisabled(), 'Cho sửa lon/chai sau nhập, giữ số lượng mỗi thùng/két');
  await page.locator('#product-base-unit').selectOption('can');
  await click(page, '#product-form button[type=submit]');
  const converted = await read();
  check(converted.products[1].baseUnit === 'can' && converted.products[1].packSize === 28 && converted.transactions.find(t => t.id === 'current').items[0].unit === 'can', 'Chuyển chai sang lon cập nhật phiếu lẻ và giữ quy cách');
  await page.locator('[data-page=overview]').click();
  check(await page.locator('#total-sold').textContent() === '26 lon', 'Đã bán cộng đúng sau chuyển loại');
  await reload(page);
  check((await read()).products[1].baseUnit === 'can' && await page.locator('#total-sold').textContent() === '26 lon', 'Chuyển loại và card đã bán giữ đúng sau tải lại');

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Không tràn ngang ở ${width}px`);
    if (width !== 390) await page.screenshot({ path: `output/playwright/undo-sold-${width}.png`, fullPage: true });
  }
  check(errors.length === 0, 'Không có lỗi JavaScript');
  return { passed: checks.length, checks };
}
