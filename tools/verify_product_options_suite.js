const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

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

const os = require('node:os');
const ARTIFACTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'poolbuy-'));
console.log('Test artifacts:', ARTIFACTS_DIR);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH
  });

  const results = {
    tests: [],
    screenshots: []
  };

  function addResult(name, pass, details) {
    results.tests.push({ name, status: pass ? 'PASS' : 'FAIL', details });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}: ${details}`);
  }

  const context = await localContext(browser);
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  // TEST 1: Load Product 42 (T-Shirt with Size chips and Color / Hue swatches)
  console.log('--- Testing Product 42 (Size + Color) ---');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${site.href}index.php?route=product/product&product_id=42`, { waitUntil: 'networkidle' });

  // Check container & heading
  const container = await page.$('#pb-options-container');
  addResult('Container Exists', !!container, 'Found #pb-options-container');

  const titleText = await page.$eval('.pb-opt-card__title', el => el.textContent.trim());
  addResult('Options Heading Text', titleText === 'Available Options', `Heading: "${titleText}"`);

  const helperText = await page.$eval('.pb-opt-card__helper', el => el.textContent.trim());
  addResult('Options Helper Line', helperText === 'Select all required options to continue', `Helper: "${helperText}"`);

  // Check Color swatches
  const colorGroup = await page.$('.pb-opt-group[data-option-name*="color"]');
  const swatches = await colorGroup.$$('.pb-opt-swatch');
  addResult('Color Swatches Rendered', swatches.length >= 4, `Found ${swatches.length} color swatches`);

  // Check white swatch border
  const whiteSwatch = await colorGroup.$('.pb-opt-swatch[title*="White"]');
  if (whiteSwatch) {
    const borderColor = await whiteSwatch.evaluate(el => window.getComputedStyle(el).borderColor);
    addResult('White Swatch Contrast Border', borderColor !== 'rgba(0, 0, 0, 0)', `Border: ${borderColor}`);
  }

  // Check Size chips
  const sizeGroup = await page.$('.pb-opt-group[data-option-name*="size"]');
  const chips = await sizeGroup.$$('.pb-opt-chip');
  addResult('Size Chips Rendered', chips.length >= 4, `Found ${chips.length} size chips`);

  // Check Price modifier on 2XL / 3XL chip
  const chipWithPrice = await sizeGroup.$('.pb-opt-chip .pb-opt-chip-price');
  if (chipWithPrice) {
    const pText = await chipWithPrice.textContent();
    addResult('Price Modifier in Chip', pText.includes('₹'), `Price text: "${pText}"`);
  }

  // TEST 2: Validation Failure on Required Options
  console.log('--- Testing Missing Option Validation ---');
  // Click direct add to cart without selecting options
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url().includes('cart.add')),
    page.click('#button-cart')
  ]);
  await page.waitForTimeout(300);

  const errors = await page.$$('.pb-opt-error-slot.d-block');
  addResult('Validation Error Slots Displayed', errors.length >= 1, `Visible error count: ${errors.length}`);

  const hasExclamationIcon = await page.$('.pb-opt-error-slot.d-block .fa-circle-exclamation');
  addResult('Error Warning Icon Injected', !!hasExclamationIcon, 'Found fa-circle-exclamation icon');

  // TEST 3: Selection Sync & Error Clearing
  console.log('--- Testing Chip Selection & Error Clearing ---');
  // Click first size chip
  const firstChip = chips[0];
  const chipName = await firstChip.getAttribute('data-name');
  await firstChip.click();
  await page.waitForTimeout(200);

  // Check native select value
  const nativeSizeSelect = await sizeGroup.$('.pb-opt-native-select');
  const selectedSizeVal = await nativeSizeSelect.inputValue();
  addResult('Chip to Select Sync', !!selectedSizeVal, `Native select value: ${selectedSizeVal}`);

  // Check label row status text
  const sizeStatusText = await sizeGroup.$eval('.pb-opt-status-val', el => el.textContent.trim());
  addResult('Label Row Status Updated', sizeStatusText === chipName, `Status: "${sizeStatusText}"`);

  // Check error cleared on size
  const sizeErrorVisible = await sizeGroup.$eval('.pb-opt-error-slot', el => el.classList.contains('d-block'));
  addResult('Size Error Cleared After Selection', !sizeErrorVisible, 'Error slot is now hidden');

  // Now click a color swatch
  const firstSwatch = swatches[0];
  const swatchName = await firstSwatch.getAttribute('data-name');
  await firstSwatch.click();
  await page.waitForTimeout(200);

  const nativeColorSelect = await colorGroup.$('.pb-opt-native-select');
  const selectedColorVal = await nativeColorSelect.inputValue();
  addResult('Swatch to Select Sync', !!selectedColorVal, `Native color select value: ${selectedColorVal}`);

  const colorStatusText = await colorGroup.$eval('.pb-opt-status-val', el => el.textContent.trim());
  addResult('Color Label Row Status Updated', colorStatusText === swatchName, `Status: "${colorStatusText}"`);

  // TEST 4: Successful Add-to-Cart with Options Selected
  console.log('--- Testing Successful Add-to-Cart ---');
  const [successResponse] = await Promise.all([
    page.waitForResponse(res => res.url().includes('cart.add')),
    page.click('#button-cart')
  ]);
  await page.waitForTimeout(300);

  const successAlert = await page.$('.alert-success');
  addResult('Add-to-Cart Parity Success', !!successAlert, 'Alert success banner displayed');

  // TEST 5: Responsive & Overlap Testing across 5 viewports
  console.log('--- Testing Viewports & Overlaps ---');
  const viewports = [
    { name: '1920', width: 1920, height: 1080 },
    { name: '1440', width: 1440, height: 900 },
    { name: '1366', width: 1366, height: 768 },
    { name: '1024', width: 1024, height: 768 },
    { name: '375', width: 375, height: 667 }
  ];

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(150);

    // Bounding box overlap test inside options container
    const overlapResult = await page.evaluate(() => {
      const card = document.getElementById('pb-options-container');
      if (!card) return { pass: false, reason: 'Card not found' };
      const cardRect = card.getBoundingClientRect();

      const items = card.querySelectorAll('.pb-opt-chip, .pb-opt-swatch');
      const rects = [];
      for (const item of items) {
        const r = item.getBoundingClientRect();
        // Check horizontal overflow outside card
        if (r.right > cardRect.right + 2 || r.left < cardRect.left - 2) {
          return { pass: false, reason: `Element overflows card at ${item.textContent || item.title}` };
        }
        rects.push(r);
      }

      // Check pairwise intersection
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          const intersects = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
          if (intersects) {
            return { pass: false, reason: `Overlap between element ${i} and ${j}` };
          }
        }
      }
      return { pass: true };
    });

    addResult(`Overlap Test @ ${vp.name}px`, overlapResult.pass, overlapResult.reason || '0 overlaps, 0 overflow');

    // Capture screenshots for artifacts
    const shotPath = path.resolve(ARTIFACTS_DIR, `after_opt_prod42_${vp.name}.png`);
    const optCard = await page.$('#form-product');
    if (optCard) {
      await optCard.screenshot({ path: shotPath });
      results.screenshots.push(shotPath);
    }
  }

  // TEST 6: Progressive Enhancement (Disabled JavaScript)
  console.log('--- Testing Progressive Enhancement (JS Disabled) ---');
  const noJsContext = await localContext(browser, { javaScriptEnabled: false });
  const noJsPage = await noJsContext.newPage();
  await noJsPage.setViewportSize({ width: 1440, height: 900 });
  await noJsPage.goto(`${site.href}index.php?route=product/product&product_id=42`, { waitUntil: 'networkidle' });

  // Native select should remain visible when JS is disabled
  const nativeSelectVisible = await noJsPage.$eval('.pb-opt-native-select', el => {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetHeight > 0;
  });
  addResult('Progressive Enhancement Fallback', nativeSelectVisible, 'Native select is visible and usable without JS');

  // TEST 7: Other Option Products (Product 34, 52, 54, 35)
  console.log('--- Testing Other Option Products ---');
  const otherProducts = [
    { id: 34, name: 'Hex Bolts Kit (Thread & Grade)' },
    { id: 52, name: 'Cuban Chain (Chain Length & Grade)' },
    { id: 54, name: 'Gemstone Bracelets (Variety)' },
    { id: 35, name: 'Corrugated Cartons (Pack Size)' }
  ];

  for (const prod of otherProducts) {
    await page.goto(`${site.href}index.php?route=product/product&product_id=${prod.id}`, { waitUntil: 'networkidle' });
    const hasOpt = await page.$('#pb-options-container');
    addResult(`Product ${prod.id} Options Rendered`, !!hasOpt, `${prod.name}`);
    const shotPath = path.resolve(ARTIFACTS_DIR, `after_opt_prod${prod.id}_1440.png`);
    const formProduct = await page.$('#form-product');
    if (formProduct) {
      await formProduct.screenshot({ path: shotPath });
      results.screenshots.push(shotPath);
    }
  }

  // TEST 8: Console Errors Check
  addResult('Console Error Check', consoleErrors.length === 0, consoleErrors.length === 0 ? '0 console errors' : consoleErrors.join('; '));

  await browser.close();

  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'options_test_results.json'), JSON.stringify(results, null, 2));
  console.log('=== All Options Tests Complete ===');
  if (results.tests.some(test => test.status === 'FAIL')) process.exitCode = 1;
})().catch(error => {
  console.error(error);
  process.exit(1);
});
