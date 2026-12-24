// Run against a local static server so real browser WASM, imports and model weights are exercised.
const { chromium } = require('playwright');
const {createServer} = require('node:http');
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const {INITIAL_POOLS} = require('../../src/lib/mock-data.ts');
const {compareOffers} = require('../../src/lib/sourcing.ts');
const server = createServer((req,res)=>{
  if(req.url === '/poolbuy-ranker.js'){
    res.setHeader('Content-Type','text/javascript');
    res.end(readFileSync('public/poolbuy-ranker.js'));
  } else res.end('<html lang="en"><title>Worker check</title></html>');
});
async function main() {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage();
    page.on('requestfailed',r=>console.log('Failed resource',new URL(r.url()).pathname.slice(0,110),r.failure()?.errorText));
    page.on('console',m=>console.log(m.text().split('?')[0].slice(0,220)));
    await page.goto('http://127.0.0.1:'+server.address().port);
    const cases = [
      ['Heavy black cotton T-shirts for screen printing',50,25000,'pool-1'],
      ['Braided USB-C cables for high-power charging',60,30000,'pool-4'],
      ['Navy blue cotton blanks for a clothing boutique',30,15000,'pool-3'],
      ['Drop shoulder tees for a streetwear brand',50,30000,'pool-1'],
      ['Phone accessories for fast power delivery',50,30000,'pool-4'],
      ['Blue fabric for a boutique clothing collection',50,30000,'pool-3']
    ];
    let correct=0;
    for(const [brief,n,b,expected] of cases){
      const items=compareOffers(INITIAL_POOLS,n,b).filter(r=>!r.reasons.length).map(r=>({id:r.pool.id,passage:r.passage}));
      const start=Date.now();
      const ids=await page.evaluate(input=>new Promise((resolve,reject)=>{
        const w=window.worker ||= new Worker('/poolbuy-ranker.js',{type:'module'});
        w.onerror=e=>reject(Error(e.message));
        w.onmessage=({data})=>{
          if(data.error) reject(Error(data.error));
          if(data.ids) resolve(data.ids);
        };
        w.postMessage(input);
      }),{brief,items});
      assert.deepEqual([...ids].sort(),items.map(r=>r.id).sort());
      correct+=Number(ids[0]===expected);
      console.log({brief,ids,expected,ms:Date.now()-start});
    }
    console.log('First choice matches:',correct,'/',cases.length);
    assert.ok(correct >= 5,'Fewer than five of six expected products ranked first');
    const {catalogPools}=require('../../src/lib/catalog.ts')
    const {shortlist}=require('../../src/lib/sourcing.ts')
    for(const [brief,expected] of [['Heavy black cotton T-shirts for screen printing','pool-42'],['Lightweight mesh running shoes','pool-2009']]){
      const items=shortlist(catalogPools,brief,50,50000).filter(x=>!x.reasons.length).map(x=>({id:x.pool.id,passage:x.passage}))
      assert.ok(items.some(x=>x.id===expected))
      const ids=await page.evaluate(input=>new Promise((resolve,reject)=>{
        window.worker.onmessage=({data})=>{if(data.error)reject(Error(data.error)); if(data.ids)resolve(data.ids)}
        window.worker.postMessage(input)
      }),{brief,items})
      assert.deepEqual([...ids].sort(),items.map(x=>x.id).sort())
      console.log('Full catalog',brief,ids,'expected',expected,'rank',ids.indexOf(expected)+1)
    }
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
