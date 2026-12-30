const assert = require('node:assert/strict');
const test = require('node:test');
const {words,buildIndex,makeQuery,assess,compare,unsupportedNegative,unsupportedSpec} =
  require('../../upload/catalog/view/javascript/pb-assist.js');
const rows = require('../../upload/catalog/view/javascript/pb-assist.json');
const index = buildIndex(rows);
function retrieve(query,strict=false) {
  const request = makeQuery(query,index);
  return rows.flatMap(([id]) => {
    const evidence = assess(index,id,request,strict);
    return evidence ? [{id,...evidence}] : [];
  }).sort(compare);
}
test('technical specifications have identical tokens with or without spacing and trailing decimals',()=>{
  assert.deepEqual(words('5 HP 7.50HP 240 GSM 50 kilograms 35 litres 5-ply'),
    ['5hp','7.5hp','240gsm','50kg','35l','5ply']);
  assert.deepEqual(words('7.5 HP'),words('7.50HP'));
  assert.deepEqual(words('5.0 HP'),words('5HP'));
  assert.notDeepEqual(words('5HP'),words('15 HP'));
  assert.notDeepEqual(words('240 GSM'),words('240ml'));
  assert.deepEqual(words('constructor boxes batteries shoes'),['constructor','box','battery','shoe']);
});
test('numeric requirements must match actual title evidence, even when a SKU mentions the measurement',()=>{
  const sample = buildIndex([[1,'Drainage pump 15 HP','PUMP-5HP'],[2,'Drainage pump 5 HP','PUMP-15HP'],[3,'5mm pump','MODEL-5HP']]);
  const request = makeQuery('5 HP pump',sample);
  assert.equal(assess(sample,1,request,false),null);
  assert.equal(assess(sample,3,request,false),null);
  assert.deepEqual(assess(sample,2,request,true).missing,[]);
  assert.deepEqual(retrieve('5 HP pump').map(v=>v.id),[28,65,2267]);
  assert.deepEqual(retrieve('15 HP pump'),[]);
  assert.deepEqual(retrieve('7.50 HP pump').map(v=>v.id),[109]);
  assert.deepEqual(retrieve('240 GSM cotton T-shirts').map(v=>v.id),[42]);
  assert.deepEqual(retrieve('400 GSM cotton T-shirts'),[]);
});
test('exact SKU selection does not match shared SKU fragments or substitute another listing',()=>{
  for (const query of ['TX-5HP-PUMP','sku TX-5HP-PUMP','SKU: tx-5hp-pump']) {
    assert.deepEqual(retrieve(query).map(v=>v.id),[28]);
  }
  assert.deepEqual(retrieve('sku: PB-DEMO-20106-8').map(v=>v.id),[2008]);
  assert.deepEqual(retrieve('sku: NO-SUCH-LISTING'),[]);
});
test('strict mode rejects partial terms; prefix suggestions remain explicitly unconfirmed',()=>{
  const a = retrieve('cotton T-shirts black').find(v=>v.id===42);
  assert.ok(a.missing.includes('black'));
  assert.ok(!retrieve('cotton T-shirts black',true).some(v=>v.id===42));
  const b = retrieve('submer').find(v=>v.id===28);
  assert.ok(b.hits.includes('submer'));
  assert.deepEqual(b.missing,['submer']);
});
test('fully matched titles rank above common partial matches',()=>{
  for (const [query,id] of [['steel safety boots',2253],['7.5 HP pump',109],['240 ml feeding bottles',2091],['50 kg cement',2145]]) {
    const result = retrieve(query);
    assert.equal(result[0].id,id,query);
    assert.deepEqual(result[0].missing,[],query);
  }
});
test('unsupported exclusions cannot be silently interpreted as positive keywords',()=>{
  for (const q of ['pump without steel','not cotton','cotton ke bina','cotton नहीं','exclude leather']) assert.ok(unsupportedNegative(q),q);
  assert.ok(!unsupportedNegative('5HP pump'));
});

test('measurement comparisons and ranges are not silently converted into exact specifications or budgets',()=>{
  for (const q of ['pump under 5 HP','pump >5HP','pump 5-10 HP','pump 5 to 10 HP','pump -5HP','pump at least 5 HP']) assert.ok(unsupportedSpec(q),q);
  assert.ok(!unsupportedSpec('5 HP pump under ₹25,000'));
  assert.ok(!unsupportedSpec('5-ply carton'));
});
