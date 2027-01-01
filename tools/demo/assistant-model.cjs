// Evaluate the actual OpenCart header assistant, using only checked-in sample data.
// No store account, live offers, customer information or hosted inference is needed.
const { chromium } = require('playwright');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const root = resolve(__dirname, '../..');
const assets = {
  '/catalog/view/javascript/pb-assist.js': ['application/javascript', 'upload/catalog/view/javascript/pb-assist.js'],
  '/catalog/view/javascript/pb-assist.json': ['application/json', 'upload/catalog/view/javascript/pb-assist.json'],
  '/extension/poolbuy/catalog/view/javascript/poolbuy-ranker.js': ['application/javascript', 'public/poolbuy-ranker.js']
};
const cases = [
  { language: 'English', brief: 'submersible drainage pump', expected: 28 },
  { language: 'Hindi/English', brief: 'मुझे marathon के लिए जूते चाहिए', expected: 2009 },
  { language: 'Hinglish', brief: 'mujhe sooti T-shirts chahiye', expected: [42, 2003] },
  { language: 'English', brief: 'lightweight mesh running shoes', expected: 2009 },
  { language: 'Hindi', brief: 'मुझे 5 HP का पंप चाहिए', expected: [28, 65, 2267] },
  { language: 'Hinglish', brief: 'mujhe screen printing ke liye sooti T-shirts chahiye', expected: 42 }
];
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (assets[path]) {
    const [type, file] = assets[path];
    res.writeHead(200, { 'Content-Type': type });
    return res.end(readFileSync(resolve(root, file)));
  }
  if (path !== '/') { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<!doctype html><html lang="en"><title>Sample assistant benchmark</title><body><input class="pb-ei-search-input"><script src="/catalog/view/javascript/pb-assist.js"></script></body></html>');
});
const rankOf = (ids, expected) => ids.findIndex(id => [expected].flat().includes(id)) + 1;
const round = n => Math.round(n * 100) / 100;
function summarize(results, key) {
  if (!results.length) return null;
  const sorted = results.map(row => row[key].ms).sort((a,b) => a-b);
  return {
    count: results.length,
    top1: results.filter(row => row[key].rank === 1).length,
    mrr: round(results.reduce((sum,row) => sum + (row[key].rank ? 1 / row[key].rank : 0),0) / results.length),
    medianMs: round((sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.ceil((sorted.length-1)/2)]) / 2)
  };
}
async function main() {
  const keywordOnly = process.argv.includes('--keyword-only');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' }),
    ...(process.env.BROWSER_PROXY ? { proxy: { server: process.env.BROWSER_PROXY, bypass: 'localhost,127.0.0.1' } } : {})
  });
  try {
    const page = await browser.newPage();
    page.on('requestfailed', req => {
      // Never log a brief, cookies, signed URLs or request headers.
      const url = new URL(req.url());
      console.log('Resource unavailable:', url.hostname, url.pathname.slice(0,100), req.failure()?.errorText);
    });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.locator('.pb-ai-open').click();
    await page.locator('#pb-assist [data-check]:enabled').waitFor();
    const results = [];
    const getIds = () => Array.from(document.querySelectorAll('#pb-assist section article a'))
      .map(a => new URL(a.href).searchParams.get('product_id')).filter(Boolean).map(Number);
    // Keep the same product brief while changing budget and quantity by follow-up.
    const apply = async brief => {
      await page.locator('#pb-assist input[type=search]').fill(brief);
      await page.locator('#pb-assist [data-apply]').click();
      return page.evaluate(getIds);
    };
    const exact = await apply('5 HP pump 2 units under ₹29,580');
    assert.ok(exact.includes(28), 'Exact sample budget must include the drainage pump');
    assert.ok(!(await apply('budget ₹29,579')).includes(28), 'One rupee below budget must exclude it');
    await apply('budget ₹200000');
    assert.ok((await apply('make it 2')).includes(28));
    assert.ok(!(await apply('make it 9')).includes(28), 'Quantity above available sample stock must exclude it');
    await page.locator('#pb-assist [data-reset]').click();
    console.log('Budget and stock follow-ups passed.');
    // Keep the default keyword-only run network-free while still testing the
    // user's model failure and evidence guard via deterministic worker replies.
    if (keywordOnly) {
      const cotton = await apply('cotton T-shirts');
      assert.deepEqual(cotton,[42,2003,2007,81,83]);
      await page.evaluate(() => {
        window.Worker = class {
          postMessage() {
            queueMicrotask(() => this.onmessage({data:{ids:[2007,2003,81,42,83]}}));
          }
          terminate() {}
        };
      });
      await page.locator('#pb-assist [data-rank]').click();
      await page.locator('#pb-assist [role=status]').filter({hasText:'Ranked by SmolLM2'}).waitFor();
      assert.deepEqual(await page.evaluate(getIds),[2003,42,2007,81,83]);
      await apply('cotton T-shirts');
      await page.evaluate(() => {
        window.Worker = class {
          postMessage() {
            queueMicrotask(() => this.onmessage({data:{ids:[42,42,81,2007,83]}}));
          }
          terminate() {}
        };
      });
      await page.locator('#pb-assist [data-rank]').click();
      await page.locator('#pb-assist [role=status]').filter({hasText:'AI unavailable'}).waitFor();
      assert.deepEqual(await page.evaluate(getIds),cotton);
      // The shared worker is also used in saved comparison: test the same
      // evidence constraint there with two candidates and a reversed ranking.
      await page.locator('#pb-assist section article').nth(0).getByRole('button',{name:'Save to compare'}).click();
      await page.locator('#pb-assist section article').nth(2).getByRole('button',{name:'Save to compare'}).click();
      await page.locator('#pb-saved summary').click();
      await page.locator('[data-fit]').fill('cotton T-shirts');
      await page.evaluate(() => {
        window.Worker = class {
          postMessage() {
            queueMicrotask(() => this.onmessage({data:{ids:[2007,42]}}));
          }
          terminate() {}
        };
      });
      await page.locator('[data-fit-rank]').click();
      const fitStatus = page.locator('[data-fit-status]');
      await fitStatus.filter({hasText:'Heavyweight 240 GSM Combed Cotton'}).waitFor();
      assert.ok(!(await fitStatus.textContent()).includes('Polyester'));
      await page.locator('[data-fit-status]').getByRole('button',{name:'Draft for AI match'}).click();
      assert.match(await page.locator('[data-draft] textarea').inputValue(),/TX-240-TSHIRT/);
      await page.locator('[data-discard]').click();
      await page.locator('[data-clear]').click();
      console.log('Simulated search and saved-comparison guard, quote draft, and invalid-response fallback passed.');
    }
    for (const entry of cases) {
      const baseline = await page.evaluate(brief => {
        const dialog = document.querySelector('#pb-assist');
        dialog.querySelector('[data-reset]').click();
        const start = performance.now();
        dialog.querySelector('input[type=search]').value = brief;
        dialog.querySelector('[data-apply]').click();
        const ms = performance.now() - start;
        const ids = Array.from(dialog.querySelectorAll('section article a'))
          .map(a => new URL(a.href).searchParams.get('product_id')).filter(Boolean).map(Number);
        return { ids, ms };
      }, entry.brief);
      assert.ok(baseline.ids.length >= 2, 'Need competing eligible candidates for ' + entry.brief);
      const keyword = { ...baseline, ms: round(baseline.ms), rank: rankOf(baseline.ids, entry.expected) };
      assert.ok(keyword.rank > 0, 'Expected candidate was not retrieved for ' + entry.brief);
      const result = { ...entry, keyword };
      if (!keywordOnly) {
        const start = Date.now();
        await page.locator('#pb-assist [data-rank]').click();
        const status = page.locator('#pb-assist [role=status]');
        await status.filter({ hasText: /Ranked by SmolLM2|AI unavailable/ }).waitFor({ timeout: 190000 });
        const ids = await page.evaluate(getIds);
        assert.deepEqual([...ids].sort((a,b)=>a-b), [...keyword.ids].sort((a,b)=>a-b), 'AI may only reorder the keyword shortlist');
        const missing = await page.locator('#pb-assist section article').evaluateAll(articles =>
          articles.map(article => {
            const warning = [...article.querySelectorAll('small')].find(el => el.textContent.startsWith('Not confirmed by title or SKU: '));
            return warning ? warning.textContent.split(': ')[1].split(', ').length : 0;
          }));
        assert.deepEqual(missing,[...missing].sort((a,b)=>a-b),'Ranking must preserve evidence tiers');
        const message = await status.textContent();
        if (message.includes('AI unavailable')) {
          assert.deepEqual(ids, keyword.ids, 'Fallback must preserve keyword ranking');
          result.failure = { ms: Date.now()-start, message };
          // An unavailable model cannot contribute measured relevance. Stop further downloads.
          results.push(result);
          console.log(JSON.stringify(result));
          break;
        }
        result.model = { ids, ms: Date.now()-start, rank: rankOf(ids, entry.expected) };
      }
      results.push(result);
      console.log(JSON.stringify(result));
    }
    const paired = results.filter(row => row.model);
    console.log(JSON.stringify({
      planned: cases.length,
      keyword: summarize(results, 'keyword'),
      pairedKeyword: summarize(paired, 'keyword'),
      model: summarize(paired, 'model'),
      firstModelMs: paired[0]?.model.ms ?? null,
      // The app terminates workers after each request. Later timings are cached
      // assets/new worker sessions, not warm inference on a persistent model.
      laterModelMs: paired.slice(1).map(row => row.model.ms)
    }));
    if (!keywordOnly) assert.equal(paired.length, cases.length, 'Real model comparison incomplete; do not report fallback as a model result');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
