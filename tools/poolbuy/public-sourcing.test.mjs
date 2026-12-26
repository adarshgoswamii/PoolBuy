import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_POOLS as pools } from '../../src/lib/mock-data.ts';
import { quote, compareOffers, evidence, validRanking } from '../../src/lib/sourcing.ts';

test('budget gate includes the same fee and tax as join',()=>{
  assert.deepEqual(quote(50,340),{subtotal:17000,platformFee:340,gst:3060,totalAmount:20400});
  const first = budget=>compareOffers(pools,50,budget).find(r=>r.pool.id==='pool-1');
  assert.deepEqual(first(20400).reasons,[]);
  assert.deepEqual(first(20399).reasons,['Over budget by ₹1']);
});
test('eligible lists for all three public examples',()=>{
  for(const [n,b,ids] of [[50,25000,['pool-4','pool-1','pool-3']],[60,30000,['pool-4','pool-1','pool-3']],[30,15000,['pool-1','pool-3']]]) {
    assert.deepEqual(compareOffers(pools,n,b).filter(r=>!r.reasons.length).map(r=>r.pool.id),ids);
  }
});
test('capacity, expiry and closed status block suggestions',()=>{
  const stale = {...pools[0],expires_at:'2000-01-01'};
  for(const [pool,n] of [[pools[0],121],[pools[1],20],[stale,30],[pools[0],24]])
    assert.ok(compareOffers([pool],n,999999)[0].reasons.length);
  assert.deepEqual(compareOffers(pools,2.1,4000),[]);
});
test('accept only permutations of eligible IDs',()=>{
  for (const value of [['a','a'],['a'],['a','b','c'],['a','x'],null])
    assert.equal(validRanking(['a','b'],value),false);
  assert.ok(validRanking(['a','b'],['b','a']));
});
test('evidence is literal and flags exclusions and unrelated requests',()=>{
  assert.deepEqual(evidence('Need black cotton without plastic','Black cotton shirt'),
    {shared:['black','cotton'],absent:['without','plastic'],negative:true});
  assert.deepEqual(evidence('Bulk ceramic mugs for tea','USB-C cable for charging').shared,[]);
});

import { catalogPools, catalogCategories } from '../../src/lib/catalog.ts'
import { shortlist } from '../../src/lib/sourcing.ts'
import { existsSync } from 'node:fs'
test('full seed links categories, illustrations, tiers and available inventory',()=>{
 assert.equal(new Set(catalogPools.map(p=>p.product_id)).size,351)
 assert.equal(catalogCategories.length,14)
 for(const p of catalogPools){
  assert.ok(catalogCategories.find(c=>c.id===p.product.category_id)?.subcategories.some(s=>s.id===p.product.subcategory_id))
  assert.ok(p.moq-p.reserved_qty>=p.min_per_buyer)
  for(const img of p.product.images)assert.ok(existsSync('public'+img))
  p.tiers.slice(1).forEach((t,i)=>assert.ok(t.min_qty>p.tiers[i].min_qty&&t.unit_price<p.tiers[i].unit_price))
 }
})
test('live catalog retrieval respects the 5% GST and hard budget boundary',()=>{
 const get=b=>shortlist(catalogPools,'Heavy black cotton T-shirts for screen printing',50,b)
 const rows=get(22872)
 assert.equal(rows[0].pool.id,'pool-42')
 assert.equal(rows[0].amounts.totalAmount,22872)
 assert.equal(rows.filter(r=>!r.reasons.length).length,4)
 assert.ok(!get(22871).some(r=>r.pool.id==='pool-42'&&!r.reasons.length))
 assert.deepEqual(shortlist(catalogPools,'zzznomatch',50,10000),[])
})
