// Run with Playwright. No database or authenticated browser is required.
const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright')
const file = path.resolve(__dirname, '../../upload/extension/poolbuy/catalog/view/javascript/help.js')
const source = require('node:fs').readFileSync(file, 'utf8')

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH})
  try {
    for (const workspace of ['Buyer', 'Seller', 'Console']) {
      const page = await browser.newPage({viewport:{width: workspace === 'Seller' ? 1280 : 360, height: 640}})
      page.setDefaultTimeout(3000)
      const failures = []
      page.on('request', req => failures.push(req.url()))
      page.on('pageerror', err => failures.push(err.message))
      await page.setContent(`<form><input name="token" value="private-test"><button type="button" data-pb-help-open>Help</button></form>
        ${workspace === 'Seller' ? '<nav data-pb-seller-hub></nav>' : ''}
        <script data-workspace="${workspace.toLowerCase()}">${source}</script>`)
      const panel = page.locator('#pb-help')
      const result = panel.locator('section')
      const input = panel.locator('input')
      await page.click('[data-pb-help-open]')
      assert.equal(await panel.locator('[aria-pressed=true]').innerText(), workspace)
      assert.equal(await panel.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true)
      assert.equal(await panel.locator('nav').innerText().then(s => s.includes('Console')), workspace === 'Console')
      const cases = workspace === 'Console' ? [
        ['approve vendor', /Open Sellers/], ['run lifecycle', /state changes/], ['gateway keys', /test mode/]
      ] : [
        ['How do I cancel my reservation?', /withdraw/], ['minimum order quantity', /MOQ/],
        ['compare suppliers', /Compare offers with AI/], ['track rfq', /My RFQs/], ['ऑर्डर कहाँ है', /purchasing account/],
        ['forgot password', /forgotten password/], ['How do I add products?', /Review listing/],
        ['seller payout', /Settlements|payouts/], ['what is the weather today', /No close match/],
        ['<img src=x onerror=alert(1)>', /No close match/]
      ]
      for (const [question, expected] of cases) {
        await input.fill(question)
        await input.press('Enter')
        assert.match(await result.innerText(), expected, question + ' => ' + await result.innerText())
        assert.equal(await input.inputValue(), '')
      }
      for (const tab of await panel.locator('nav button').all()) {
        await tab.click()
        for (const faq of await panel.locator('li button').all()) {
          await faq.click()
          assert.equal(await result.locator('h3').innerText(), await faq.innerText())
          assert.doesNotMatch(await result.innerText(), /private-test/)
          if (workspace === 'Console') assert.equal(await result.locator('a').count(), 0)
        }
      }
      await input.fill('discard this')
      await input.press('Escape')
      assert.equal(await panel.locator('dialog').isVisible(), false)
      await page.click('[data-pb-help-open]')
      assert.equal(await input.inputValue(), '')
      assert.equal(await result.textContent(), '')
      assert.deepEqual(failures, [])
      await page.close()
      console.log(workspace + ' help passed')
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
