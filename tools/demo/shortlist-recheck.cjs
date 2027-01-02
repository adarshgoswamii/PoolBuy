// Browser-level tests use a disposable same-origin fixture and never hit the hosted store.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const origin = 'http://poolbuy.test';
const script = readFileSync(require.resolve('../../upload/catalog/view/javascript/pb-assist.js'),'utf8');
const rows = require('../../upload/catalog/view/javascript/pb-assist.json');
const selected = [[31,2],[28,2]];
const reply = {sameSellingUnit:true,offers:[
  {productId:31,quantity:2,unit:'Units',totalPaise:3145000,sellerVerification:'UNVERIFIED',eligible:false,
    reasons:['OVER_BUDGET','SELLER_VERIFICATION_REQUIRED']},
  {productId:28,quantity:2,unit:'Units',totalPaise:2465000,sellerVerification:'VERIFIED',eligible:true,reasons:[]}
]};
async function run(browser,width) {
  const page = await browser.newPage({viewport:{width,height:850}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(7000);
  await page.addInitScript(picks=>localStorage.setItem('poolbuy.shortlist.v1',JSON.stringify(picks)), selected);
  let response=reply, status=200, delay, requested, requests=0;
  await page.route('**/*',async route=>{
    const pathname=new URL(route.request().url()).pathname;
    if (pathname==='/') return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><input class="pb-ei-search-input"><script src="/assistant.js" defer></script>'});
    if (pathname==='/assistant.js') return route.fulfill({contentType:'application/javascript; charset=utf-8',body:script});
    if (pathname.endsWith('/pb-assist.json')) return route.fulfill({json:rows});
    if (pathname==='/api/v1/offers/compare') {
      requests++;
      requested=route.request().postDataJSON();
      assert.equal(route.request().method(),'POST');
      assert.equal(route.request().headers()['content-type'],'application/json');
      const current=response, code=status;
      if (delay) await delay;
      return route.fulfill({status:code,json:current}).catch(()=>{}); // A changed shortlist aborts its old request.
    }
    return route.abort();
  });
  await page.goto(origin);
  await page.getByRole('button',{name:'Find products with AI'}).click();
  await page.locator('#pb-saved summary').click();
  const panel=page.locator('[data-batch]'), budget=panel.locator('[data-batch-budget]');
  const submit=panel.locator('[data-batch-check]'), note=panel.locator('[data-batch-status]');
  const results=panel.locator('[data-batch-results] li');
  const saved=page.locator('[data-saved] article');
  await panel.waitFor();
  await submit.click();
  assert.equal(requests,0);
  assert.match(await note.innerText(),/whole rupee merchandise budget/);
  await budget.fill('30000');
  await panel.getByRole('checkbox').check();
  await submit.click();
  await results.last().waitFor();
  assert.deepEqual(requested,{productIds:[31,28],quantity:2,budgetPaise:3000000,verifiedOnly:true});
  assert.match(await results.first().innerText(),/₹31,450.00 merchandise · Over merchandise budget; Seller verification required/);
  assert.match(await results.last().innerText(),/₹24,650.00 merchandise · Meets merchandise limits/);
  assert.match(await note.innerText(),/1 of 2 meet the merchandise limits/);
  assert.equal(await panel.locator('a').count(),0);
  const box=await submit.boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=width,'Button fits viewport');
  // Changing the cap clears eligibility and prices synchronously.
  await budget.fill('30001');
  assert.equal(await results.count(),0);
  let release;
  delay=new Promise(resolve=>{release=resolve});
  const oldRequest = page.waitForRequest(req=>req.url().endsWith('/api/v1/offers/compare'));
  await submit.click();
  await oldRequest;
  await budget.fill('30000');
  release(); delay=null;
  assert.equal(await results.count(),0);
  await submit.click();
  await results.last().waitFor();
  assert.equal(await results.count(),2);
  // A fresh check discovers changed capacity. Never keep old actionable estimates.
  response=structuredClone(reply);
  response.offers[1].reasons=['INSUFFICIENT_CAPACITY'];
  response.offers[1].eligible=false;
  await submit.click();
  await results.last().filter({hasText:'Insufficient remaining capacity'}).waitFor();
  assert.match(await page.locator('[data-source]').innerText(),/Previous estimates hidden/);
  assert.equal(await saved.getByText('Request quote').count(),0);
  status=503;
  await submit.click();
  await note.filter({hasText:'Current comparison unavailable'}).waitFor();
  assert.equal(await results.count(),0);
  status=200;response=reply;
  await page.clock.install();
  await submit.click();
  await results.last().waitFor();
  await page.clock.fastForward(61000);
  assert.match(await note.innerText(),/Comparison expired/);
  assert.equal(await results.count(),0);
  await submit.click();
  await results.last().waitFor();
  await saved.first().getByRole('button',{name:/^Remove/}).click();
  assert.equal(await results.count(),0);
  assert.equal(await panel.isVisible(),false);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width+'px: explicit cap, exact paise, restricted eligibility, invalidation, recovery, expiry and changed shortlist passed');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {for(const width of [375,1440]) await run(browser,width);}
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
