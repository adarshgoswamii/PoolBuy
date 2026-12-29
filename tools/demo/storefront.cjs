// Run against the local OpenCart demo with Playwright installed.
const assert = require('node:assert/strict')
const {chromium} = require('playwright')

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH})
  const origin = process.env.POOLBUY_URL || 'http://127.0.0.1:8309'
  try {
    for (const width of [320,390,768,1024,1440]) {
      const page = await browser.newPage({viewport:{width,height:960}})
      page.setDefaultTimeout(6000)
      await page.goto(origin)
      await page.locator('.pb-market-hero img').evaluate(img => img.decode())
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      await page.click('#browseCatDropdown')
      if (width < 992) {
        await page.locator('#pbMobileCatDrawer.pb-drawer-open').waitFor()
        await page.locator('.pb-mobile-cat-btn').first().click()
        await page.click('#pbMobileBackBtn')
      } else {
        await page.locator('#pbMegaDropdown.show').waitFor()
      }
      await page.keyboard.press('Escape')
      await page.mouse.move(2,2)
      await page.keyboard.press('Control+k')
      const search = page.locator('.pb-jump input')
      await search.waitFor()
      assert.ok(await search.evaluate(el => el === document.activeElement))
      const box = await page.locator('#pb-feature-wrap .dropdown-menu').boundingBox()
      assert.ok(box.x >= -1 && box.x + box.width <= width + 1)
      await search.fill('track my')
      assert.equal(await page.locator('#pb-feature-wrap li:not(.pb-jump):visible').count(), 1)
      await page.keyboard.press('Escape')
      const quote = page.locator('.pb-market-actions a[href="#pb-rfq-card"]')
      await quote.click()
      await page.fill('#rfq-product', 'Test cartons')
      await page.click('.pb-market-tools a[href="#pb-savings"]')
      for (const [name,value] of Object.entries({regular:'12',group:'10',units:'20'})) {
        await page.fill('#pb-savings input[name='+name+']',value)
      }
      assert.match(await page.innerText('#pb-savings output'),/40/)
      await quote.click()
      assert.equal(await page.inputValue('#rfq-product'),'Test cartons')
      await page.click('#pb-rfq-card summary')
      await page.click(width < 992 ? '.pb-bottom-nav [data-pb-help-open]' : '.pb-help-launch')
      await page.locator('#pb-help dialog').waitFor()
      await page.keyboard.press('Escape')
      await page.emulateMedia({reducedMotion:'reduce'})
      assert.equal(await page.locator('html').evaluate(el => getComputedStyle(el).scrollBehavior),'auto')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
