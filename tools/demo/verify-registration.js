// Local-only negative registration smoke test. Never creates an account.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const base = new URL(process.env.POOLBUY_URL || 'http://127.0.0.1:8309/');
  assert(['localhost', '127.0.0.1'].includes(base.hostname), 'Only test a local disposable store');
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const api = new URL('index.php?route=extension/poolbuy/auth.register', base).href;
    for (const route of ['account/login', 'account/register']) {
      await page.goto(new URL('index.php?route=' + route, base).href);
      const token = await page.locator('input[name="pb_register_token"]').getAttribute('value');
      assert.match(token || '', /^[a-f0-9]{64}$/);
      const missing = await (await context.request.post(api, { form: {} })).json();
      assert.match(missing.error.general, /invalid or expired/i);
      const invalid = await (await context.request.post(api, { form: { pb_register_token: 'invalid' } })).json();
      assert.match(invalid.error.general, /invalid or expired/i);
      const get = await (await context.request.get(api)).json();
      assert.match(get.error.general, /invalid or expired/i);
      const valid = await (await context.request.post(api, { form: { pb_register_token: token } })).json();
      assert.ok(valid.error.firstname, 'Valid token reaches normal field validation without creating an account');
      assert.ok(!valid.error.general);
    }
    console.log('PASS both registration forms and server-side token checks');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

