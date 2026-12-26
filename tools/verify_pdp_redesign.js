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

const BASE_URL = `${site.href}index.php?route=product/product&product_id=`;

const viewports = [
  { name: '1920', width: 1920, height: 1080, dpr: 1 },
  { name: '1536', width: 1536, height: 864, dpr: 1 },
  { name: '1440', width: 1440, height: 900, dpr: 1 },
  { name: '1440_zoom125', width: 1152, height: 720, dpr: 1.25 },
  { name: '1366', width: 1366, height: 768, dpr: 1 },
  { name: '1280', width: 1280, height: 800, dpr: 1 },
  { name: '1024', width: 1024, height: 768, dpr: 1 },
  { name: '768', width: 768, height: 1024, dpr: 1 },
  { name: '414', width: 414, height: 896, dpr: 1 },
  { name: '375', width: 375, height: 667, dpr: 1 }
];

const testProducts = [
  { id: 28, name: 'Titan-X Submersible Pump (Active)' },
  { id: 29, name: 'Water Filtration Vessels (Active)' },
  { id: 31, name: 'EliteFlow Filtration Pump (Active)' },
  { id: 32, name: 'CrystalPure Chlorine Tablets (86% full)' },
  { id: 33, name: 'Scaffolding Swivel Coupler (90% full)' },
  { id: 34, name: 'Grade 8.8 Hex Bolts Kit (Closing 40h)' },
  { id: 35, name: 'MasterPack Corrugated Cartons' },
  { id: 36, name: 'Ceramic Mosaic XL Pool Tiles' },
  { id: 40, name: 'Steel Wire Rope Reel' },
  { id: 115, name: 'Heavy Duty SS 304 4-Burner Gas Range' }
];

async function verify() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  const results = {
    data_parity: [],
    viewport_tests: {},
    functional_regression: {},
    breadcrumb_fix: {},
    overlaps: [],
    errors: []
  };

  console.log('--- Step 1: Testing Data Parity across 10 Products ---');
  const context = await localContext(browser, { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  for (const prod of testProducts) {
    try {
      await page.goto(`${BASE_URL}${prod.id}`, { waitUntil: 'networkidle' });
      const data = await page.evaluate(() => {
        const title = document.querySelector('#product-info .pb-pdp-title');
        const units = document.querySelector('#product-info .pb-pdp-units-bold');
        const pct = document.querySelector('#product-info .pb-pdp-pool-pct');
        const price = document.querySelector('#product-info .pb-pdp-pool-price-val');
        const direct = document.querySelector('#product-info .pb-pdp-direct-struck');
        const savings = document.querySelector('#product-info .pb-pdp-savings-badge');
        const nextTier = document.querySelector('#product-info .pb-pdp-next-tier-msg');
        const time = document.querySelector('#product-info .pb-pdp-pool-time');
        const ref = document.querySelector('#product-info .pb-pdp-ref-code');
        const meta = document.querySelector('#product-info .pb-pdp-meta-line');
        const ratingRow = document.querySelector('#product-info .pb-pdp-rating-row');

        return {
          title: title ? title.textContent.trim() : null,
          units: units ? units.textContent.trim() : null,
          pct: pct ? pct.textContent.trim() : null,
          price: price ? price.textContent.trim() : null,
          direct: direct ? direct.textContent.trim() : null,
          savings: savings ? savings.textContent.trim() : null,
          nextTier: nextTier ? nextTier.textContent.trim() : null,
          time: time ? time.textContent.trim() : null,
          ref: ref ? ref.textContent.trim() : null,
          meta: meta ? meta.textContent.trim().replace(/\s+/g, ' ') : null,
          hasRatingRow: !!ratingRow
        };
      });

      results.data_parity.push({
        id: prod.id,
        name: prod.name,
        extracted: data
      });
      console.log(`Product ${prod.id} (${prod.name}):`, data.units, data.price, data.time);
    } catch (err) {
      results.errors.push({ id: prod.id, error: err.message });
    }
  }

  console.log('--- Step 2: Testing Functional Regression ---');
  try {
    await page.goto(`${BASE_URL}28`, { waitUntil: 'networkidle' });

    // Join Pool button
    const btnJoin = await page.$('#pb-btn-join-pool-main');
    const hasJoinBtn = !!btnJoin;

    // Quantity selector buttons
    const btnPlus = await page.$('#pb-qty-plus');
    const inputQty = await page.$('#input-quantity');
    let qtyInitial = inputQty ? await inputQty.inputValue() : 0;
    if (btnPlus) {
      await btnPlus.click();
    }
    let qtyAfter = inputQty ? await inputQty.inputValue() : 0;

    // Copy Ref button test
    const copyBtn = await page.$('.pb-pdp-ref-copy-btn');
    let copyTriggered = false;
    if (copyBtn) {
      await copyBtn.click();
      await page.waitForTimeout(100);
      const copyLabel = await page.$eval('.pb-pdp-copy-label', el => el.textContent.trim());
      copyTriggered = (copyLabel === 'Copied!');
    }

    // JSON-LD structured data check
    const jsonLd = await page.$eval('script[type="application/ld+json"]', el => el.textContent).catch(() => null);

    results.functional_regression = {
      hasJoinBtn,
      qtyInitial,
      qtyAfter,
      qtyIncremented: Number(qtyAfter) > Number(qtyInitial),
      copyRefTriggered: copyTriggered,
      hasJsonLd: !!jsonLd
    };
  } catch (err) {
    results.functional_regression.error = err.message;
  }

  console.log('--- Step 3: Testing Breadcrumb Fix on Product 115 ---');
  try {
    await page.goto(`${BASE_URL}115`, { waitUntil: 'networkidle' });
    const crumbData = await page.evaluate(() => {
      const last = document.querySelector('.breadcrumb .breadcrumb-item:last-child');
      const link = last ? last.querySelector('a') : null;
      const s = last ? window.getComputedStyle(last) : null;
      const ls = link ? window.getComputedStyle(link) : null;

      return {
        text: last ? last.textContent.trim() : null,
        titleAttr: link ? link.getAttribute('title') : (last ? last.getAttribute('title') : null),
        textOverflow: ls ? ls.textOverflow : (s ? s.textOverflow : null),
        overflow: ls ? ls.overflow : (s ? s.overflow : null)
      };
    });
    results.breadcrumb_fix = crumbData;
  } catch (err) {
    results.breadcrumb_fix.error = err.message;
  }

  await context.close();

  console.log('--- Step 4: Testing Viewports & Capturing After Screenshots ---');
  const screenshotProducts = [
    { id: 28, label: 'prod28_active' },
    { id: 34, label: 'prod34_closing_40h' },
    { id: 33, label: 'prod33_nearly_full_90pct' },
    { id: 115, label: 'prod115_long_title' }
  ];

  for (const vp of viewports) {
    const vpContext = await localContext(browser, {
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: vp.dpr
    });
    const vpPage = await vpContext.newPage();

    try {
      await vpPage.goto(`${BASE_URL}28`, { waitUntil: 'networkidle' });

      // Check card dimensions and overlaps
      const cardInfo = await vpPage.evaluate(() => {
        const card = document.querySelector('.pb-pdp-pool-card');
        const title = document.querySelector('.pb-pdp-title');
        const meta = document.querySelector('.pb-pdp-meta-line');
        const status = document.querySelector('.pb-pdp-status-row');
        const s = card ? window.getComputedStyle(card) : null;

        // Check horizontal scroll
        const hasHScroll = document.documentElement.scrollWidth > document.documentElement.clientWidth;

        // Check element bounding boxes for collisions
        let collisions = [];
        const elements = [title, meta, status, card].filter(Boolean);
        for (let i = 0; i < elements.length; i++) {
          const r1 = elements[i].getBoundingClientRect();
          for (let j = i + 1; j < elements.length; j++) {
            const r2 = elements[j].getBoundingClientRect();
            const overlap = !(r1.right <= r2.left || r1.left >= r2.right || r1.bottom <= r2.top || r1.top >= r2.bottom);
            if (overlap) {
              collisions.push({ el1: elements[i].className, el2: elements[j].className });
            }
          }
        }

        return {
          bg: s ? s.backgroundColor : null,
          borderTop: s ? s.borderTop : null,
          borderRadius: s ? s.borderRadius : null,
          cardWidth: card ? card.getBoundingClientRect().width : 0,
          cardHeight: card ? card.getBoundingClientRect().height : 0,
          hasHScroll,
          collisions
        };
      });

      results.viewport_tests[vp.name] = cardInfo;

      // Screenshots for primary viewports (1440, 1366, 1024, 375)
      if (['1440', '1366', '1024', '375'].includes(vp.name)) {
        for (const prod of screenshotProducts) {
          await vpPage.goto(`${BASE_URL}${prod.id}`, { waitUntil: 'networkidle' });
          const mainCol = await vpPage.$('.pb-pdp-col-main');
          if (mainCol) {
            await mainCol.scrollIntoViewIfNeeded();
            await mainCol.screenshot({
              path: path.join(ARTIFACTS_DIR, `after_pdp_top_${prod.label}_${vp.name}.png`)
            });
          }
        }
      }
    } catch (err) {
      results.errors.push({ vp: vp.name, error: err.message });
    } finally {
      await vpContext.close();
    }
  }

  await browser.close();

  fs.writeFileSync(
    path.join(ARTIFACTS_DIR, 'pdp_redesign_results.json'),
    JSON.stringify(results, null, 2)
  );

  const failures = results.errors.map(item => JSON.stringify(item));
  for (const { id, extracted } of results.data_parity) {
    for (const key of ['title', 'units', 'pct', 'price', 'time', 'nextTier']) {
      if (!extracted[key]) failures.push(`Product ${id} missing ${key}`);
    }
  }
  const regression = results.functional_regression;
  if (regression.error) failures.push(regression.error);
  for (const field of ['hasJoinBtn', 'qtyIncremented', 'copyRefTriggered', 'hasJsonLd']) {
    if (!regression[field]) failures.push(`Product 28 failed ${field}`);
  }
  if (!results.breadcrumb_fix.text) failures.push(results.breadcrumb_fix.error || 'Product 115 missing breadcrumb');
  for (const [name, info] of Object.entries(results.viewport_tests)) {
    if (!info.cardWidth || !info.cardHeight || info.hasHScroll || info.collisions.length) {
      failures.push(`Viewport ${name}: ${JSON.stringify(info)}`);
    }
  }
  if (failures.length) throw new Error(failures.join('\n'));
  console.log('PDP redesign checks passed.');
}

verify().catch(error => {
  console.error(error);
  process.exit(1);
});
