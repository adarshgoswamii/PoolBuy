// Live evaluation only. Never replace unavailable model calls with sample predictions.
const {createEngine} = require('./engine.cjs');
const candidates = ['Stainless steel water bottle 750 ml','Plastic school water bottle 500 ml',
  'Insulated steel flask 1 L','Ceramic tea mug','Cotton shopping bag'].map((title,id)=>({id,title,unit:'pieces'}));
const cases = [
  ['Steel water bottle, no plastic',[0]],
  ['स्कूल के लिए प्लास्टिक की पानी की बोतल चाहिए',[1]],
  ['A 1 litre insulated flask',[2]],
  ['Tea cups made of ceramic',[3]],
  ['कपड़े का शॉपिंग बैग',[4]],
  ['Glass water bottle',[]],
  ['A 2 litre insulated flask',[]],
  ['Water bottles in plastic or steel',[0,1]]
];

async function main() {
  const engine = createEngine();
  let baseline = 0, reviewed = 0, manual = 0;
  const exact = (actual,want) => actual.length === want.length && want.every(id=>actual.includes(id));
  for (const [brief,expected] of cases) {
    const start = Date.now();
    const {ballots,decisions} = await engine.run({brief,candidates});
    if (ballots.some(b=>b.status !== 'ok')) throw Error('Model unavailable or malformed output. No aggregate scores reported.');
    const single = ballots[0].matches;
    const selected = decisions.filter(d=>d.decision==='suggest').map(d=>d.id);
    const uncertain = decisions.filter(d=>d.decision==='manual').map(d=>d.id);
    baseline += Number(exact(single,expected));
    reviewed += Number(exact(selected,expected));
    manual += uncertain.length;
    console.log(JSON.stringify({brief,expected,single,selected,uncertain,calls:ballots.length,ms:Date.now()-start}));
  }
  console.log(JSON.stringify({cases:cases.length,singleExact:baseline,reviewExact:reviewed,manualItems:manual}));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
