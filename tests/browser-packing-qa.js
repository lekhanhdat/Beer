// Origin kiểm thử riêng; luôn khôi phục dữ liệu và mốc sao lưu ban đầu.
async (page) => {
  const checks = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const check = (ok, name) => { if (!ok) throw new Error(name); checks.push(name); };
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('kho-bia.data.v1')));
  const downloadText = async selector => {
    const pending = page.waitForEvent('download'); await page.locator(selector).click();
    const stream = await (await pending).createReadStream();
    const chunks = []; for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  };
  await page.goto('http://127.0.0.1:18765');
  const original = await page.evaluate(() => ['kho-bia.data.v1', 'kho-bia.last-backup.v1'].map(key => [key, localStorage.getItem(key)]));
  try {
    await page.evaluate(() => localStorage.setItem('kho-bia.data.v1', JSON.stringify({ version: 3, products: [], transactions: [], reviews: [] })));
    await page.reload(); await page.setViewportSize({ width: 1440, height: 1000 });
    for (const baseUnit of ['bottle', 'can']) for (const size of [28, 24]) {
      await page.locator('[data-page=catalog]').click(); await page.locator('#add-product').click();
      check(await page.locator('#product-pack-size').inputValue() === '24', 'Thêm bia mặc định 24');
      await page.locator('#product-name').fill(`Bia ${baseUnit === 'can' ? 'lon' : 'chai'} ${size}`);
      await page.locator('#product-base-unit').selectOption(baseUnit);
      await page.locator('#product-pack-size').fill(String(size));
      check((await page.locator('#product-initial-label').textContent()).includes(baseUnit === 'can' ? 'thùng' : 'két'), 'Nhãn tồn đầu kỳ theo lon/chai');
      await page.locator('#product-initial').fill('1'); await page.locator('#product-date').fill('2026-12-01');
      if (size === 28 && baseUnit === 'bottle') await page.locator('#product-dialog').screenshot({ path: 'output/playwright/packing-product.png' });
      await page.locator('#product-form button[type=submit]').click();
      check(!await page.locator('#product-dialog').isVisible(), `Lưu ${size} ${baseUnit}`);
    }
    const products = (await read()).products;
    check(products.every(p => p.baseUnit && [24, 28].includes(p.packSize)), 'Danh mục lưu đúng quy cách riêng');
    await page.locator('[data-page=overview]').click();
    check((await page.locator('#total-stock').textContent()) === '52 chai · 52 lon', 'Tổng nhiều quy cách tách lon/chai');
    await page.locator('[data-type=out]').click();
    await page.locator('#transaction-date').fill('2026-12-01'); await page.locator('#transaction-operator').fill('Minh');
    for (let n = 0; n < products.length; n++) {
      if (n) await page.locator('#add-item').click();
      const row = page.locator('.item-row').nth(n), p = products[n];
      await row.locator('.item-product').selectOption(p.id);
      check((await row.locator('.item-unit option').allTextContents()).join('|') === (p.baseUnit === 'bottle' ? 'Két|Chai' : 'Thùng|Lon'), 'Đơn vị dòng phiếu theo loại bia');
      await row.locator('.item-unit').selectOption(p.baseUnit); await row.locator('.item-quantity').fill('2');
    }
    check(await page.locator('#editor-total').textContent() === '4 chai · 4 lon', 'Tổng phiếu hỗn hợp tách đúng đơn vị');
    await page.locator('#save-transaction').click();
    const transaction = (await read()).transactions[0];
    check(!!transaction && transaction.items.length === 4, 'Lưu phiếu nhiều quy cách');
    check(await page.locator('#monthly-out').textContent() === '4 chai · 4 lon', 'Thống kê tháng không quy đổi sai');
    for (const p of products) {
      const row = page.locator('#stock-list tbody tr').filter({ hasText: p.name });
      check((await row.locator('.stock-quantity').textContent()) === `${p.packSize - 2} ${p.baseUnit === 'bottle' ? 'chai' : 'lon'}`, `Xuất 2 còn ${p.packSize - 2} đúng đơn vị`);
    }
    await page.reload();
    check(await page.locator('#total-stock').textContent() === '48 chai · 48 lon', 'Tải lại giữ đúng tồn 24/28');
    const bottle28 = products.find(p => p.baseUnit === 'bottle' && p.packSize === 28);
    await page.locator('[data-page=catalog]').click(); await page.locator(`[data-edit-product="${bottle28.id}"]`).click();
    check(await page.locator('#product-base-unit').isDisabled() && await page.locator('#product-pack-size').isDisabled(), 'Khóa quy cách khi đã có phiếu');
    await page.locator('#product-dialog [data-close]').first().click();
    await page.locator('[data-page=history]').click();
    const csv = await downloadText('#history-csv');
    check(csv.includes('"chai","Minh","2"') && csv.includes('"chai","28"') && csv.includes('"lon","24"'), 'CSV ghi đúng chai/lon và quy cách');
    await page.locator(`[data-edit-transaction="${transaction.id}"]`).first().click();
    check(await page.locator('.item-unit').first().inputValue() === 'bottle', 'Mở sửa giữ đơn vị chai');
    await page.locator('.item-quantity').first().fill('3'); await page.locator('#save-transaction').click();
    check((await page.locator('#stock-list tbody tr').filter({ hasText: bottle28.name }).textContent()).includes('25 chai'), 'Sửa phiếu chai tính lại tồn đúng');
    await page.locator('[data-page=history]').click(); await page.locator(`[data-edit-transaction="${transaction.id}"]`).first().click();
    await page.locator('.item-quantity').first().fill('2'); await page.locator('#save-transaction').click();
    await page.locator('#open-review').click();
    await page.locator('#review-from').fill('2026-12-01'); await page.locator('#review-to').fill('2026-12-01'); await page.locator('#review-to').dispatchEvent('change');
    check((await page.locator('#review-preview-summary').textContent()).includes('4 chai · 4 lon'), 'Màn hình xác nhận dùng đúng đơn vị tổng');
    await page.locator('#reviewer-name').fill('Quản lý'); await page.locator('#save-review').click();
    await page.locator('[data-page=backup]').click();
    const backupText = await downloadText('#export-json'), backup = JSON.parse(backupText);
    check(backup.version === 3 && backup.products.find(p => p.id === bottle28.id).packSize === 28, 'JSON v3 xuất đủ quy cách');
    await page.locator('[data-page=history]').click(); await page.locator(`[data-delete-transaction="${transaction.id}"]`).first().click();
    await page.locator('#confirm-action').click();
    check((await read()).transactions.length === 0 && await page.locator('#total-stock').textContent() === '52 chai · 52 lon', 'Xóa phiếu trả lại đúng tồn');
    await page.locator('[data-page=backup]').click();
    await page.locator('#import-file').setInputFiles({ name: 'packing-v3.json', mimeType: 'application/json', buffer: Buffer.from(backupText) });
    await page.locator('#confirm-action').click();
    check(await page.locator('#total-stock').textContent() === '48 chai · 48 lon', 'Khôi phục JSON giữ đúng tồn, không nhân lại');
    await page.locator('[data-page=overview]').click();
    await page.locator('#stock-pdf').click();
    check((await page.locator('#stock-report tbody tr').filter({ hasText: bottle28.name }).textContent()) === 'Bia chai 2828 chai/két26 chai', 'Báo cáo ghi 28 chai/két còn 26 chai');
    check((await page.locator('#stock-report .report-total').textContent()).includes('48 chai · 48 lon'), 'Báo cáo tổng không trộn chai và lon');
    await page.emulateMedia({ media: 'print' }); await page.pdf({ path: 'output/playwright/packing-stock.pdf', preferCSSPageSize: true }); await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 320, height: 800 });
    await page.locator('#stock-report-dialog').screenshot({ path: 'output/playwright/packing-report-mobile.png' });
    await page.locator('[data-close=stock-report-dialog]').click();
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '320px không tràn ngang');
    await page.locator('.item-product').first().selectOption(bottle28.id); await page.locator('.item-unit').first().selectOption('bottle');
    const can24 = products.find(p => p.baseUnit === 'can' && p.packSize === 24);
    await page.locator('.item-product').first().selectOption(can24.id);
    check(await page.locator('.item-unit').first().inputValue() === 'can', 'Đổi loại bia tự đổi đơn vị lẻ chai sang lon');
    await page.locator('.item-product').first().selectOption(bottle28.id); await page.locator('[data-type=out]').click();
    await page.locator('.item-unit').first().selectOption('bottle'); await page.locator('.item-quantity').first().fill('27');
    await page.locator('#transaction-operator').fill('Minh'); await page.locator('#save-transaction').click();
    check((await page.locator('#transaction-error').textContent()).includes('thiếu 1 chai') && (await read()).transactions.length === 1, 'Chặn xuất vượt tồn chai và giữ dữ liệu');
    check(errors.length === 0, 'Không có lỗi JavaScript');
    return { passed: checks.length, checks };
  } finally {
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(entries => { for (const [key, value] of entries) { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } }, original);
    await page.reload();
  }
}
