const assert = require('node:assert/strict');
const {cost} = require('../upload/extension/poolbuy/catalog/view/javascript/sourcing.js');
const mode = process.argv[2];
assert.ok(process.argv.length <= 3 && [undefined, '--release-local', '--railway'].includes(mode),
  'Usage: node backend/check-store.cjs [--release-local | --railway]');
const origin = mode === '--railway' ? 'https://poolbuy-production.up.railway.app' : 'http://127.0.0.1:8309';
const base = mode ? origin : 'http://127.0.0.1:8080';
const store = origin + '/index.php?route=extension/poolbuy/pool.sourcing&language=en-gb';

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
  let schema;
  for (let attempt = 1; attempt <= 3; attempt++) {
    schema = await fetch(base + '/openapi.json', {signal: AbortSignal.timeout(30000)});
    if (mode !== '--railway' || schema.status !== 503 || attempt === 3) break;
    console.warn('Hosted contract returned 503. Retrying in five seconds.');
    await schema.body?.cancel();
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  assert.equal(schema.status, 200, 'Offer contract unavailable at ' + base);
  const spec = await schema.json();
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
    assert.ok(total > 1, 'Expected a positive test budget after subtracting one paise');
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
  // Hosted releases can lag behind main. A local/release image must expose
  // the new comparison contract; an old hosted image is reported explicitly.
  if (!spec.paths['/api/v1/offers/compare']) {
    assert.equal(mode,'--railway','The local release must expose the batch comparison API');
    console.log('Hosted image predates batch comparison; batch check not run.');
  } else {
    assert.ok(offers.length >= 2, 'Batch check requires at least two open pools');
    const selected = [offers[0],offers.at(-1)];
    const quantity = Math.min(...selected.map(row=>row.min));
    const request = {productIds:selected.map(row=>row.id),quantity,budgetPaise:Number.MAX_SAFE_INTEGER,verifiedOnly:false};
    const response = await fetch(base + '/api/v1/offers/compare', {
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(request),signal:AbortSignal.timeout(15000)
    });
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const comparison = await response.json();
    assert.equal(comparison.sameSellingUnit,selected.every(row=>row.unit===selected[0].unit));
    const expected = selected.map(row=>{
      const reasons = [];
      if(quantity < row.min) reasons.push('BELOW_MINIMUM');
      if(quantity > row.capacity) reasons.push('INSUFFICIENT_CAPACITY');
      return {productId:row.id,quantity,unit:row.unit,totalPaise:cost(String(row.price), quantity),
        sellerVerification:row.verifiedSeller ? 'VERIFIED' : 'UNVERIFIED',eligible:!reasons.length,reasons};
    });
    assert.deepEqual(comparison.offers,expected);
    console.log('Batch comparison passed for', request.productIds);
  }
  console.log(base, 'OpenCart snapshot size:', offers.length, 'offer checks passed:', indices.size * 4);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
