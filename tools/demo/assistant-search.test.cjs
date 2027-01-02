const assert = require('node:assert/strict');
const test = require('node:test');
const {words,buildIndex,makeQuery,assess,compare,unsupportedNegative,unsupportedSpec,facetKey,categoryView,evidenceOrder} =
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

test('category suggestions count all eligible matches before the five-card limit',()=>{
  const request = makeQuery('5 HP pump',index);
  const eligible = rows.flatMap(([id,title,sku,unit,min,parent,leaf])=>{
    const evidence = assess(index,id,request,false);
    return evidence ? [{id,categoryKey:facetKey(parent,leaf),...evidence}] : [];
  }).sort(compare);
  const labels = new Map([
    ['210_21007','Pumps'],['210_1013','Booster motors'],['214_1103','Agricultural pumps']
  ]);
  const view = categoryView(eligible,labels,null);
  assert.equal(view.total,3);
  assert.deepEqual(view.options.map(({key,count})=>[key,count]),[
    ['210_21007',1],['210_1013',1],['214_1103',1]
  ]);
  assert.deepEqual(categoryView(eligible,labels,'210_1013').visible.map(row=>row.id),[65]);
  // A later budget or stock check may eliminate the selected category.
  const narrowed = categoryView(eligible.filter(row=>row.id===28),labels,'210_1013');
  assert.equal(narrowed.count,0);
  assert.deepEqual(narrowed.visible,[]);
  assert.deepEqual(narrowed.options.find(row=>row.key==='210_1013'),{key:'210_1013',name:'Booster motors',count:0});
});
test('additional categories stay reachable and unknown metadata is never guessed',()=>{
  const labels = new Map(Array.from({length:6},(_,i)=>['1_'+i,'Category '+i]));
  const eligible = Array.from({length:10},(_,i)=>({id:i,categoryKey:i===9?'unknown':'1_'+(i%6)}));
  const view = categoryView(eligible,labels,null);
  assert.equal(view.total,10);
  assert.equal(view.visible.length,5);
  assert.equal(view.options[0].count,2);
  assert.deepEqual(view.more.map(row=>row.key),['1_4','1_5']);
  const selected = categoryView(eligible,labels,'1_5');
  assert.deepEqual(selected.visible.map(row=>row.id),[5]);
  assert.ok(selected.options.some(row=>row.key==='1_5'));
  assert.ok(!selected.more.some(row=>row.key==='1_5'));
  assert.equal(categoryView(eligible,new Map(),null).options.length,0);
  assert.equal(categoryView(eligible,new Map(),null).visible.length,5);
});

test('model can break evidence ties but cannot promote polyester ahead of cotton matches',()=>{
  const items = retrieve('cotton T-shirts').slice(0,5);
  assert.deepEqual(items.map(row=>row.id),[42,2003,2007,81,83]);
  // Real SmolLM2 ranking observed against these same sample listings.
  const ordered = evidenceOrder(items,[2007,2003,81,42,83]);
  assert.deepEqual(ordered.map(row=>row.id),[2003,42,2007,81,83]);
  assert.deepEqual(ordered[2].missing,['cotton']);
  const shoes = retrieve('marathon shoes').slice(0,2);
  assert.deepEqual(evidenceOrder(shoes,[2009,2008]).map(row=>row.id),[2009,2008]);
});
test('invalid model rankings cannot change candidate membership',()=>{
  const candidates = retrieve('cotton T-shirts').slice(0,2);
  for (const ids of [[42,42],[42,999],[42],null,'42,2003']) {
    assert.equal(evidenceOrder(candidates,ids),null);
  }
  assert.deepEqual(evidenceOrder(candidates,[2003,42]).map(row=>row.id),[2003,42]);
});

const {comparisonRequest,validatedComparison,merchandiseMoney} =
  require('../../upload/catalog/view/javascript/pb-assist.js');
const savedPumps = new Map([[31,2],[28,2]]);
test('shortlist recheck accepts comparable quantities and an explicit safe merchandise budget',()=>{
  const request = comparisonRequest(savedPumps,rows,'30000',true);
  assert.deepEqual(request.body,{productIds:[31,28],quantity:2,budgetPaise:3000000,verifiedOnly:true});
  for (const input of ['', '0','1.5','1e5','90071992547410','-1']) {
    assert.equal(comparisonRequest(savedPumps,rows,input,false),null,input);
  }
  for (const picks of [[[28,2]],[[28,2],[31,3]],[[28,2],[42,2]],[[28,2],[999999,2]]]) {
    assert.equal(comparisonRequest(new Map(picks),rows,'30000',false),null);
  }
  assert.equal(merchandiseMoney(9007199254740991),'₹9,00,71,99,25,47,409.91');
  assert.equal(merchandiseMoney(2465001),'₹24,650.01');
});

function batchFixture() {
  const request = comparisonRequest(savedPumps,rows,'30000',true);
  const offers = [
    {productId:31,quantity:2,unit:'Units',totalPaise:3145000,sellerVerification:'UNKNOWN',
      eligible:false,reasons:['OVER_BUDGET','SELLER_VERIFICATION_REQUIRED']},
    {productId:28,quantity:2,unit:'Units',totalPaise:2465001,sellerVerification:'VERIFIED',eligible:true,reasons:[]}
  ];
  return {request,value:{sameSellingUnit:true,offers}};
}
test('batch recheck preserves actual cents and eligibility while rejecting mismatched responses',()=>{
  const {request,value}=batchFixture();
  assert.deepEqual(validatedComparison({...value,offers:[...value.offers].reverse()},request),value.offers);
  const cases = [
    v=>v.offers.pop(), v=>v.offers[0].productId=28, v=>v.offers[1].productId=9,
    v=>v.offers[1].quantity=3, v=>v.offers[1].unit='Packs',v=>v.sameSellingUnit=false,
    v=>v.offers[1].totalPaise=Number.MAX_SAFE_INTEGER+1,
    v=>v.offers[1].totalPaise=3000001,v=>v.offers[1].eligible=false,
    v=>v.offers[1].sellerVerification='UNKNOWN',
    v=>v.offers[1].reasons=['SOMETHING_ELSE'],
    v=>v.offers[0].reasons=['OVER_BUDGET'],
    v=>v.offers[0].reasons=['OVER_BUDGET','OVER_BUDGET']
  ];
  for (const mutate of cases) {
    const malformed=structuredClone(value);mutate(malformed);
    assert.equal(validatedComparison(malformed,request),null);
  }
});
