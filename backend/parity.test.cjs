const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {compare} = require('../upload/extension/poolbuy/catalog/view/javascript/sourcing.js');

function run(command, args, input) {
  const result = spawnSync(command, args, {input, encoding:'utf8', timeout:30000});
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test('Java matches OpenCart line totals, eligibility and every exclusion reason', () => {
  const base = {title:'Steel bottle', unit:'pieces', price:'0.1001', min:10,
    max:30, remaining:25, verified:false};
  const cases = [];
  function add(changes, quantity, budget, verifiedOnly) {
    const row = {...base, ...changes};
    const [result] = compare([row], quantity, budget, verifiedOnly);
    const reasons = result.reasons.map(s => s.toUpperCase().replaceAll(' ', '_')).sort();
    const input = [row.title,row.unit,row.price,row.min,row.max,row.remaining,row.verified,
      quantity,budget,verifiedOnly].join('\t');
    cases.push({input, expected:[result.total ?? -1,!reasons.length,reasons.join(',')].join('|')});
  }
  for (const quantity of [1,9,10,20,25,26,30,31]) {
    for (const budget of [1,200,201,500000]) {
      for (const verifiedOnly of [false,true]) {
        for (const change of [{},{max:0,remaining:50},{verified:true},{remaining:0},
          {min:0},{max:-1},{unit:''},{title:'\u00a0'},{price:'12.3456'},{price:'0.0001'},
          {price:'0'},{price:'1e4'},{price:'-1'},{price:'1.23456'},{price:'9999999999.9999'}]) {
          add(change, quantity, budget, verifiedOnly);
        }
      }
    }
  }
  const max = Number.MAX_SAFE_INTEGER;
  for (const price of ['0.0001','0.0002','9999999999']) {
    add({price,max:0,remaining:max}, max, max, false);
  }
  const out = mkdtempSync(join(tmpdir(),'poolbuy-'));
  try {
    run('javac', ['-source','21','-target','21','-d',out,
      join(__dirname,'src/main/java/app/poolbuy/sourcing/OfferPolicy.java'),
      join(__dirname,'src/test/java/app/poolbuy/sourcing/PolicyProbe.java')]);
    const actual = run('java',['-cp',out,'app.poolbuy.sourcing.PolicyProbe'],
      cases.map(c => c.input).join('\n')).trimEnd().split(/\r?\n/);
    assert.equal(actual.length, cases.length);
    cases.forEach(({input,expected},i) => assert.equal(actual[i],expected,input));
  } finally {
    rmSync(out,{recursive:true,force:true});
  }
});
