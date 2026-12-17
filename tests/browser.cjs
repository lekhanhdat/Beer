// Chỉ chạy với tests/qa_server.py, dùng bảng tạm PostgreSQL.
const { chromium } = require('playwright');
const { mkdirSync, readdirSync } = require('node:fs');
const assert = require('node:assert/strict');
const url = 'http://127.0.0.1:18766';
const ready = page => page.locator('[inert]').waitFor({ state: 'detached' });
const reload = async page => { await page.reload(); await ready(page); };
const click = async (page, selector) => {
  await page.locator(selector).click();
  await ready(page);
};
const read = page => page.evaluate(async () => (await InventoryAPI.read()).data);
const load = async (page, data) => {
  await page.evaluate(async data => {
    const { revision } = await InventoryAPI.read();
    await InventoryAPI.save(revision, Inventory.validate(data));
  }, data);
  await reload(page);
};

async function main() {
  assert.equal(await (await fetch(url + '/qa-only')).text(), 'temporary-ledger');
  mkdirSync('output/playwright', { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const file of readdirSync(__dirname).filter(f => f.endsWith('qa.js'))) {
      if (process.argv[2] && !file.includes(process.argv[2])) continue;
      const context = await browser.newContext();
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      try {
        if (!file.includes('undo') && !file.includes('report')) {
          const month = file.includes('packing') ? '12' : '11';
          await page.clock.setFixedTime(new Date(`2026-${month}-17T06:30:00Z`));
        }
        await page.goto(url);
        await ready(page);
        await load(page, { version: 3, products: [], transactions: [], reviews: [] });
        const result = await require('./' + file)(page, { url, read: () => read(page), load: data => load(page, data), ready, reload, click });
        console.log(file, result.passed);
      } catch (err) {
        console.error(file, err.message, err.stack.split('\n').filter(line => line.includes('qa.js:')));
        process.exitCode = 1;
      } finally {
        await page.context().close();
      }
    }
  } finally {
    await browser.close();
  }
}
main();
