const { chromium } = require('playwright');

const site = new URL(process.env.POOLBUY_URL || 'http://localhost/');
if (!['localhost', '127.0.0.1', '[::1]'].includes(site.hostname) ||
    !['http:', 'https:'].includes(site.protocol) || site.username || site.password || site.search || site.hash) {
  throw new Error('POOLBUY_URL must be a local storefront URL without credentials, query or fragment.');
}
if (!site.pathname.endsWith('/')) site.pathname += '/';

async function localContext(browser, options = {}) {
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin !== site.origin) {
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  if (context.routeWebSocket) {
    await context.routeWebSocket('**/*', socket => socket.close());
  }
  return context;
}

async function runSuite() {
  console.log('=== STARTING ENTIRE CATALOGUE & STOREFRONT VERIFICATION SUITE ===');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  const context = await localContext(browser, { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const results = [];
  function check(name, condition, details = '') {
    results.push({ name, pass: !!condition, details });
    console.log(`[${condition ? 'PASS' : 'FAIL'}] ${name} ${details ? '(' + details + ')' : ''}`);
  }

  // 1. Test Product #2008 (Men's Formal Derby Oxford Shoes)
  console.log('\n--- 1. Testing Product #2008 (Men Formal Derby Shoes) ---');
  await page.goto(`${site.href}index.php?route=product/product&product_id=2008`, { waitUntil: 'networkidle' });

  const p2008Title = await page.locator('h1').textContent();
  check('Product #2008 title is present', p2008Title.includes("Genuine Full-Grain Leather Men's Formal Derby Oxford Shoes"));

  const p2008MainImg = await page.locator('.pb-pdp-main-image').getAttribute('src');
  check('Product #2008 main image is derby shoes (not Nike sneaker)', p2008MainImg.includes('genuine-leather-mens-formal-derby-shoes-1'));

  const p2008Thumbs = page.locator('.pb-gallery-thumb-item');
  const p2008ThumbCount = await p2008Thumbs.count();
  check('Product #2008 has 2 gallery thumbnails', p2008ThumbCount === 2);

  // Test thumbnail click switches main image
  if (p2008ThumbCount > 0) {
    const thumb1Popup = await p2008Thumbs.nth(0).getAttribute('href');
    await p2008Thumbs.nth(0).click();
    await page.waitForTimeout(300);
    const mainAfterClick1 = await page.locator('.pb-pdp-main-image').getAttribute('src');
    check('Clicking thumbnail 1 updates main image', mainAfterClick1 === thumb1Popup, `Updated to: ${mainAfterClick1}`);

    const thumb2Popup = await p2008Thumbs.nth(1).getAttribute('href');
    await p2008Thumbs.nth(1).click();
    await page.waitForTimeout(300);
    const mainAfterClick2 = await page.locator('.pb-pdp-main-image').getAttribute('src');
    check('Clicking thumbnail 2 updates main image', mainAfterClick2 === thumb2Popup, `Updated to: ${mainAfterClick2}`);
  }

  // Test Join Pool button
  const joinBtn = page.locator('#pb-btn-join-pool-main');
  check('Join Pool button is visible and active', await joinBtn.isVisible());

  // 2. Test Product #2009 (Athletic Running Shoes)
  console.log('\n--- 2. Testing Product #2009 (Athletic Running Shoes) ---');
  await page.goto(`${site.href}index.php?route=product/product&product_id=2009`, { waitUntil: 'networkidle' });

  const p2009Thumbs = page.locator('.pb-gallery-thumb-item img');
  const p2009Count = await p2009Thumbs.count();
  let hasBackpack = false;
  for (let i = 0; i < p2009Count; i++) {
    const src = await p2009Thumbs.nth(i).getAttribute('src');
    if (src.includes('backpack') || src.includes('bag')) hasBackpack = true;
  }
  check('Product #2009 gallery contains no backpack image', !hasBackpack);

  // 3. Test Product #2253 (Industrial Safety Work Boots)
  console.log('\n--- 3. Testing Product #2253 (Safety Boots) ---');
  await page.goto(`${site.href}index.php?route=product/product&product_id=2253`, { waitUntil: 'networkidle' });
  const p2253MainImg = await page.locator('.pb-pdp-main-image').getAttribute('src');
  check('Product #2253 main image is safety work boots', p2253MainImg.includes('steel-toe-puncture-resistant-safety-boots-s3-1'));

  // 4. Test Category #20106 (Footwear Category Page)
  console.log('\n--- 4. Testing Footwear Category (path=201_20106) ---');
  await page.goto(`${site.href}index.php?route=product/category&path=201_20106`, { waitUntil: 'networkidle' });
  const catTitle = await page.locator('.pb-cat-hero__title, h1').first().textContent();
  check('Category page loads Footwear', catTitle.includes('Footwear'));

  const bannerImg = await page.locator('.pb-cathead-card__img').first().getAttribute('src');
  check('Category banner is footwear collection (not Bata building)', bannerImg.includes('footwear'), `Banner src: ${bannerImg}`);

  // 5. Test Homepage
  console.log('\n--- 5. Testing Homepage ---');
  let homeConsoleErrors = 0;
  page.on('console', msg => {
    if (msg.type() === 'error') homeConsoleErrors++;
  });
  await page.goto(`${site.href}`, { waitUntil: 'networkidle' });
  check('Homepage loads with 0 console errors', homeConsoleErrors === 0);

  // 6. Test Search Results
  console.log('\n--- 6. Testing Search Page ---');
  await page.goto(`${site.href}index.php?route=product/search&search=shoes`, { waitUntil: 'networkidle' });
  const searchResultsCount = await page.locator('.product-thumb').count();
  check('Search for "shoes" renders product cards', searchResultsCount > 0, `Found ${searchResultsCount} products`);

  // 7. Mobile Viewport Check (375x812)
  console.log('\n--- 7. Mobile Viewport Verification (375px) ---');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${site.href}index.php?route=product/product&product_id=2008`, { waitUntil: 'networkidle' });
  const mobileMainImg = page.locator('.pb-pdp-main-image');
  check('Mobile PDP renders main image correctly', await mobileMainImg.isVisible());
  const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
  check('No mobile horizontal scroll overflow (<= 375px)', bodyWidth <= 375, `scrollWidth: ${bodyWidth}px`);

  await browser.close();

  console.log('\n=== VERIFICATION SUITE SUMMARY ===');
  const passed = results.filter(r => r.pass).length;
  console.log(`Passed: ${passed} / ${results.length}`);
  if (passed === results.length) {
    console.log('ALL VERIFICATION CHECKS PASSED PERFECTLY!');
  } else {
    console.error('SOME CHECKS FAILED!');
    process.exit(1);
  }
}

runSuite().catch(err => {
  console.error('Suite error:', err);
  process.exit(1);
});
