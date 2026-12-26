const test = require('node:test');
const assert = require('node:assert/strict');
const {createEngine,normalize} = require('./engine.cjs');
const {createServer} = require('./server.cjs');
const {reviewOffers} = require('../../../upload/extension/poolbuy/catalog/view/javascript/sourcing.js');

const rows = ['Steel bottle','Plastic bottle'].map((title,id)=>({id,title,unit:'pieces',reasons:[],price:200}));
const input = {brief:'Steel only',candidates:rows};
function simulated(votes, log=[]) {
  return async (_,options)=>{
    const {model,messages} = JSON.parse(options.body);
    log.push({model,...JSON.parse(messages[1].content)});
    const selected = votes.shift();
    if (!selected) throw Error('offline');
    const matches = selected.map(id=>({id,evidence:rows[id]?.title ?? 'fake'}));
    return Response.json({done:true,message:{content:JSON.stringify({matches})}});
  };
}

test('agreement skips Gemma and strips price and unrelated metadata',async()=>{
  const log = [];
  const engine = createEngine({request:simulated([[0],[0]],log)});
  const result = await engine.run(input);
  assert.deepEqual(result.decisions.map(d=>d.decision),['suggest','no_match']);
  assert.deepEqual(log.map(l=>l.model),['qwen2.5:3b','llama3.2:3b']);
  assert.deepEqual(log[0].candidates[0],{id:0,title:'Steel bottle',unit:'pieces'});
});

test('third opinion only sees disputed items and cannot vote for excluded IDs',async()=>{
  const log = [];
  const {decisions} = await createEngine({request:simulated([[0,1],[0],[0,99]],log)}).run(input);
  assert.deepEqual(log[2].candidates.map(c=>c.id),[1]);
  assert.equal(log[2].model,'gemma2:2b');
  assert.equal(decisions[0].support.length,2);
  assert.equal(decisions[1].decision,'manual');
});

test('one outage can recover a suggestion but two cannot',async()=>{
  for (const [responses,decision] of [[[null,[0],[0]],'suggest'],[[[0],null,null],'manual']]) {
    const result = await createEngine({request:simulated(responses)}).run(input);
    assert.equal(result.decisions[0].decision,decision);
    assert.equal(result.decisions[1].decision,'manual');
  }
});

test('coalesce overlapping requests, reject competing work, then release slot',async()=>{
  const engine = createEngine({request:simulated([[0],[0],[],[]])});
  const first = engine.run(input);
  assert.equal(engine.run(input),first);
  assert.throws(()=>engine.run({...input,brief:'Other'}),{status:429});
  await first;
  assert.equal(engine.metrics().calls,2);
  await engine.run(input);
  assert.equal(engine.metrics().active,false);
  assert.equal(engine.metrics().started,2);
  assert.equal(engine.metrics().shared,1);
});

test('repeated failures open a per-model circuit and healthy probes restore it',async()=>{
  let time = 1000;
  const engine = createEngine({now:()=>time,request:simulated([null,null,null,null,[0],[0]])});
  await engine.run(input);
  await engine.run(input);
  assert.deepEqual((await engine.run(input)).ballots.map(b=>b.status),['cooldown','cooldown']);
  assert.equal(engine.metrics().calls,4);
  time += 30001;
  assert.equal((await engine.run(input)).decisions[0].decision,'suggest');
});

test('hung model calls are aborted and release the slot',{timeout:2000},async()=>{
  const keepAlive = setTimeout(()=>{},1500);
  try {
    const engine = createEngine({timeout:10,request:(_,opts)=>new Promise((resolve,reject)=>{
      opts.signal.addEventListener('abort',()=>reject(opts.signal.reason));
    })});
    const result = await engine.run(input);
    assert.ok(result.decisions.every(d=>d.decision === 'manual'));
    assert.equal(engine.metrics().active,false);
    assert.equal(engine.metrics().failures,2);
  } finally {clearTimeout(keepAlive);}
});

test('reject repeated IDs, excessive input and invalid units',()=>{
  for (const candidates of [[],[rows[0],rows[0]],[{...rows[0],id:-1}],[{...rows[1],unit:''}]])
    assert.throws(()=>normalize({brief:'x',candidates}));
  assert.throws(()=>normalize({...input,brief:'x'.repeat(501)}));
});

async function listen(t,engine) {
  const server = createServer(engine);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  return 'http://127.0.0.1:'+server.address().port;
}

test('browser adapter to real HTTP service with simulated models',async t=>{
  const url = await listen(t,createEngine({request:simulated([[0],[],[0]])}));
  const page = await (await fetch(url)).text();
  const src = page.match(/<script src="([^"]+)"/)[1];
  assert.match(await (await fetch(new URL(src,url))).text(),/Get a second opinion/);
  const result = await reviewOffers(input.brief,rows,(_,opts)=>fetch(url+'/review',opts));
  assert.deepEqual(result.matches,[{id:0,evidence:'Steel bottle'}]);
  assert.match(result.labels.get(0),/gemma2/);
  const metrics = await (await fetch(url+'/metrics')).json();
  assert.equal(metrics.calls,3);
  assert.ok(!JSON.stringify(metrics).includes(input.brief));
});

test('HTTP rejects unknown origins, invalid JSON, oversized payloads and arbitrary files',async t=>{
  const url = await listen(t,createEngine({request:simulated([])}));
  const post = (body,origin=url)=>fetch(url+'/review',{method:'POST',headers:{origin,'Content-Type':'application/json'},body});
  assert.equal((await post('{}','https://example.org')).status,403);
  assert.equal((await post('{')).status,400);
  assert.equal((await post('x'.repeat(17000))).status,413);
  assert.equal((await fetch(url+'/server.cjs')).status,404);
  assert.equal((await fetch(url+'/review',{method:'OPTIONS',headers:{Origin:'http://localhost'}})).status,204);
});
