// Chỉ dùng origin kiểm thử riêng mới; giữ và khôi phục khóa dữ liệu ban đầu.
async (page) => {
  const checks = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const check = (ok, name) => { if (!ok) throw new Error(name); checks.push(name); };
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('kho-bia.data.v1')));
  const seed = {
    version: 2, reviews: [],
    products: [
      { id: 'tiger', name: 'Tiger', initialStock: 2, initialDate: '2026-11-01', active: true },
      { id: 'heineken', name: 'Heineken', initialStock: 1, initialDate: '2026-11-01', active: true },
      { id: '333', name: '333', initialStock: 0, initialDate: '2026-11-01', active: false },
      { id: 'dai-viet', name: 'Đại Việt', initialStock: 5, initialDate: '2026-11-01', active: true }
    ],
    transactions: [
      { id: 'legacy', date: '2026-11-12', type: 'out', items: [{ productId: 'tiger', quantity: 10, unit: 'can' }], operator: 'Minh', note: '' },
      { id: 'future', date: '2026-12-05', type: 'in', items: [{ productId: 'heineken', quantity: 3, unit: 'case' }], operator: 'Minh', note: '' }
    ]
  };
  await page.goto('http://127.0.0.1:18765');
  const originalData = await page.evaluate(() => localStorage.getItem('kho-bia.data.v1'));
  try {
    const load = async data => {
      await page.evaluate(data => localStorage.setItem('kho-bia.data.v1', JSON.stringify(data)), data);
      await page.reload();
    };
    await load(seed);
    check((await page.locator('#stock-list .beer-text').allTextContents()).join('|') === '333|Đại Việt|Heineken|Tiger', 'Bảng tồn sắp ABC');
    check((await page.locator('.item-product option').allTextContents()).slice(1).join('|') === 'Đại Việt|Heineken|Tiger', 'Danh sách chọn sắp ABC, ẩn bia ngừng dùng');
    await page.locator('[data-page=catalog]').click();
    check((await page.locator('#catalog-list .beer-text').allTextContents()).join('|') === '333|Đại Việt|Heineken|Tiger', 'Danh mục sắp ABC');
    await page.locator('[data-page=history]').click();
    check((await page.locator('#filter-product option').allTextContents()).slice(1).join('|') === '333 (ngừng dùng)|Đại Việt|Heineken|Tiger', 'Bộ lọc sắp ABC');
    check((await page.locator('#history-list').textContent()).includes('Chưa ghi nhận giờ'), 'Phiếu cũ hiển thị thiếu giờ');
    await page.locator('[data-edit-transaction=legacy]').click();
    await page.locator('#transaction-note').fill('Sửa phiếu cũ');
    await page.locator('#save-transaction').click();
    check(!(await read()).transactions.find(t => t.id === 'legacy').createdAt, 'Sửa phiếu cũ không gán giờ giả');
    await page.locator('#transaction-date').fill('2026-11-12');
    await page.locator('#transaction-operator').fill('Lan');
    await page.locator('.item-product').selectOption('tiger');
    await page.locator('.item-quantity').fill('1');
    await page.locator('#save-transaction').click();
    const created = (await read()).transactions.find(t => t.operator === 'Lan');
    check(!!created?.createdAt && Math.abs(Date.now() - Date.parse(created.createdAt)) < 60000, 'Phiếu mới ghi đúng thời điểm lưu');
    await page.reload();
    await page.locator('[data-page=history]').click();
    const newRow = page.locator('#history-list tbody tr').filter({ hasText: 'Lan' });
    check((await newRow.textContent()).includes('Giờ nhập:') && !(await newRow.textContent()).includes('Chưa ghi nhận giờ'), 'Giờ nhập giữ sau tải lại và hiển thị lịch sử');
    await page.locator(`[data-edit-transaction="${created.id}"]`).click();
    check(!(await page.locator('#transaction-created-at').textContent()).includes('Chưa ghi nhận giờ'), 'Màn hình sửa hiển thị giờ gốc');
    await page.locator('#transaction-note').fill('Giữ giờ gốc');
    await page.locator('#save-transaction').click();
    check((await read()).transactions.find(t => t.id === created.id).createdAt === created.createdAt, 'Sửa phiếu giữ nguyên giờ tạo');
    await load(seed);
    await page.locator('#snapshot-date').fill('2026-11-12');
    await page.locator('#snapshot-date').dispatchEvent('change');
    await page.locator('#stock-pdf').click();
    check(await page.locator('#stock-report-dialog').isVisible(), 'Mở xem trước báo cáo');
    const rows = await page.locator('#stock-report tbody tr').allTextContents();
    check(rows.join('|') === '33324 lon/thùng0 thùng|Đại Việt24 lon/thùng5 thùng|Heineken24 lon/thùng1 thùng|Tiger24 lon/thùng1 thùng 14 lon', 'Báo cáo ABC, đúng quy cách và tồn, có tồn 0 và bia ngừng dùng');
    check((await page.locator('#stock-report').textContent()).includes('12/11/2026'), 'Báo cáo dùng ngày đang chọn');
    check((await page.locator('#stock-report .report-total').textContent()).includes('7 thùng 14 lon'), 'Tổng đúng và loại trừ phiếu tương lai');
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: 'output/playwright/ton-kho.pdf', preferCSSPageSize: true });
    check(!await page.locator('.topbar').isVisible() && !await page.locator('#print-stock').isVisible(), 'Bản in chỉ chứa báo cáo');
    await page.screenshot({ path: 'output/playwright/ton-kho-print.png', fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => { window.print = () => { window.printCalls = (window.printCalls || 0) + 1; window.printTitle = document.title; }; });
    await page.locator('#print-stock').click();
    check(await page.evaluate(() => window.printCalls === 1 && window.printTitle === 'kho-bia-ton-kho-2026-11-12'), 'Nút lưu PDF gọi cửa sổ in với tên file theo ngày');
    await page.locator('[data-close=stock-report-dialog]').click();
    check(!await page.locator('body').evaluate(el => el.classList.contains('printing-stock')), 'Đóng báo cáo phục hồi giao diện');
    await page.setViewportSize({ width: 320, height: 800 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Giao diện 320px không tràn ngang');
    await page.locator('#stock-pdf').click();
    check(await page.locator('#print-stock').isVisible(), 'Có thể lưu PDF trên màn hình nhỏ');
    await page.locator('#stock-report-dialog').screenshot({ path: 'output/playwright/ton-kho-mobile.png' });
    await page.locator('[data-close=stock-report-dialog]').click();
    const many = { version: 2, reviews: [], transactions: [], products: Array.from({ length: 85 }, (_, n) => ({ id: `bia-${n}`, name: `Bia ${n + 1} - Tên bia tiếng Việt dài để kiểm tra xuống dòng và phân trang`, initialStock: n, initialDate: '2026-11-01', active: true })) };
    await load(many);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('#stock-pdf').click();
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: 'output/playwright/ton-kho-many.pdf', preferCSSPageSize: true });
    await page.emulateMedia({ media: 'screen' });
    check(await page.locator('#stock-report tbody tr').count() === 85, 'Báo cáo có đủ 85 loại bia');
    await page.locator('[data-close=stock-report-dialog]').click();
    await load({ version: 2, reviews: [], transactions: [], products: [] });
    await page.locator('#stock-pdf').click();
    check((await page.locator('#stock-report').textContent()).includes('Chưa có loại bia') && (await page.locator('#stock-report .report-total').textContent()).includes('0 thùng'), 'Báo cáo kho trống rõ ràng');
    check(errors.length === 0, 'Không có lỗi JavaScript');
    return { passed: checks.length, checks };
  } finally {
    await page.evaluate(original => {
      if (original === null) localStorage.removeItem('kho-bia.data.v1');
      else localStorage.setItem('kho-bia.data.v1', original);
    }, originalData);
    await page.reload();
  }
}
