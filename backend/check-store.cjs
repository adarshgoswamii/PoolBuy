const assert = require('node:assert/strict');
const {cost} = require('../upload/extension/poolbuy/catalog/view/javascript/sourcing.js');
const base = 'http://127.0.0.1:8080';
const store = 'http://127.0.0.1:8309/index.php?route=extension/poolbuy/pool.sourcing&language=en-gb';

async function check(input) {
  const response = await fetch(base + '/api/v1/offers/check', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(input), signal: AbortSignal.timeout(15000)
  });
  assert.equal(response.status, 200, 'Offer check for product ' + input.productId);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

async function main() {
  const spec = await (await fetch(base + '/openapi.json')).json();
  const operation = spec.paths['/api/v1/offers/check'].post;
  const fields = operation.responses[200].content['application/json'].schema.required;
  const source = await fetch(store, {signal: AbortSignal.timeout(15000)});
  assert.equal(source.status, 200);
  const {offers} = await source.json();
  assert.ok(offers.length > 0, 'The isolated store must contain at least one open pool');
  const indices = new Set([0, Math.floor(offers.length/2), offers.length - 1]);
  for (const index of indices) {
    const {id, price, min, capacity, unit, verifiedSeller, title} = offers[index];
    assert.equal(typeof verifiedSeller, "boolean");
    assert.ok(title.trim());
    const total = cost(String(price), min);
    assert.ok(total > 1);
    const input = {productId:id, quantity:min, budgetPaise:total, verifiedOnly:false};
    const result = await check(input);
    assert.deepEqual(Object.keys(result).sort(), [...fields].sort());
    assert.deepEqual(result, {productId:id, quantity:min, unit, totalPaise:total,
      sellerVerification:verifiedSeller ? 'VERIFIED' : 'UNVERIFIED', eligible:true, reasons:[]});
    assert.deepEqual((await check({...input, budgetPaise:total-1})).reasons, ['OVER_BUDGET']);
    assert.deepEqual((await check({...input, verifiedOnly:true})).reasons, verifiedSeller ? [] : ['SELLER_VERIFICATION_REQUIRED']);
    const above = await check({...input, quantity:capacity+1, budgetPaise:Number.MAX_SAFE_INTEGER});
    assert.equal(above.eligible, false);
    assert.ok(above.reasons.includes('INSUFFICIENT_CAPACITY'));
  }
  console.log('OpenCart snapshot size:', offers.length, 'offer checks passed:', indices.size * 4);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
