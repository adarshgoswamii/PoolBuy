const test = require('node:test');
const assert = require('node:assert/strict');
const {cost,compare,shortlist} = require('../../upload/extension/poolbuy/catalog/view/javascript/sourcing.js');

const steel = {title:'Stainless steel water bottle',unit:'pieces',price:'225.0000',
  min:10,max:30,remaining:25,verified:true};
const plastic = {...steel,title:'Plastic school water bottle',price:'90',verified:false};
const offers = [steel,plastic,{...steel,price:'280'},{...steel,remaining:12}];
const rows = compare(offers,20,500000,false);
const brief = 'Reusable steel water bottles for school, no plastic';
const mock = matches => async () => Response.json({
  done:true,message:{content:JSON.stringify({matches})}
});

test('price comparisons preserve four decimals until line rounding', () => {
  assert.equal(cost('0.1001',20),201);
  assert.equal(cost('12.3456',100),123456);
  assert.equal(cost('9999999999',1000000),null);
  for (const p of ['0','-1','Infinity','1.23456','1e4']) assert.equal(cost(p,1),null);
  assert.equal(compare([steel],20,450000,false)[0].reasons.length,0);
  assert.deepEqual(compare([steel],20,449999,false)[0].reasons,['Over budget']);
});

test('quantity boundaries, capacity, unlimited maximum and verified sellers', () => {
  assert.deepEqual(rows.filter(r=>!r.reasons.length).map(r=>r.id),[1,0]);
  assert.deepEqual(compare(offers,20,500000,true).filter(r=>!r.reasons.length).map(r=>r.id),[0]);
  assert.deepEqual(compare([steel],9,500000,false)[0].reasons,['Below minimum']);
  assert.deepEqual(compare([steel],31,999999,false)[0].reasons,['Above buyer limit','Insufficient capacity']);
  assert.equal(compare([{...steel,max:0,remaining:50}],31,999999,false)[0].reasons.length,0);
  assert.throws(()=>compare(offers,1.5,100,true));
});

test('only eligible temporary IDs, titles, units and brief reach the model',async () => {
  await shortlist(brief,rows,(url,init)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    assert.equal(init.credentials,'omit');
    assert.deepEqual(JSON.parse(JSON.parse(init.body).messages[1].content),{
      brief,candidates:[{id:1,title:plastic.title,unit:'pieces'},{id:0,title:steel.title,unit:'pieces'}]
    });
    return mock([])();
  });
  assert.deepEqual(await shortlist(brief,compare(offers,20,1,false),assert.fail),[]);
});

test('discard invented, excluded, duplicate and misquoted matches', async () => {
  const valid = {id:0,evidence:'steel water bottle'};
  assert.deepEqual(await shortlist(brief,rows,mock([
    null,{id:999,evidence:'fake'},{id:2,evidence:'steel'},{id:1,evidence:'steel'},
    {id:1,evidence:' '},{id:'1',evidence:'Plastic'},valid,valid
  ])),[valid]);
});

test('failed responses never become matches', async () => {
  await assert.rejects(shortlist(brief,rows,async()=>new Response('',{status:503})));
  await assert.rejects(shortlist(brief,rows,async()=>Response.json({done:false})));
  await assert.rejects(shortlist(brief,rows,mock('invalid')));
});

test('live English and Hindi product selection', {skip:!process.env.LIVE_OLLAMA},async()=>{
  for (const request of [brief,'स्कूल के लिए स्टील की पानी की बोतलें चाहिए, प्लास्टिक नहीं']) {
    assert.deepEqual((await shortlist(request,rows)).map(m=>m.id),[0]);
  }
});

test('sample page uses the marketplace script and reproduces the documented decision',()=>{
  const fs = require('node:fs');
  const page = fs.readFileSync(__dirname + '/sourcing.html','utf8');
  const script = page.match(/<script src="([^"]+)"/)[1];
  assert.ok(fs.existsSync(__dirname + '/' + script));
  const examples = [...page.matchAll(/<article ([^>]+)>/g)].map(([,attrs])=>{
    const d = Object.fromEntries([...attrs.matchAll(/data-([\w-]+)="([^"]+)"/g)].map(([,k,v])=>[k,v]));
    return {title:d['pb-title'],unit:d.unit,price:d.price,remaining:+d.remaining,
      min:+d.min,max:+d.max,verified:d.verified==='1'};
  });
  assert.equal(examples.length,4);
  const within = budget => compare(examples,20,budget,false).filter(r=>!r.reasons.length).map(r=>r.id);
  assert.deepEqual(within(500000),[1,0]);
  assert.deepEqual(within(400000),[1]);
});
