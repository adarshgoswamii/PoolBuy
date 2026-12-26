'use strict';
const {shortlist} = require('../../../upload/extension/poolbuy/catalog/view/javascript/sourcing.js');

const models = ['qwen2.5:3b', 'llama3.2:3b', 'gemma2:2b'];
const guidance = [
  'Consider synonyms and translated product names.',
  'Check material, unit, exclusions and required features independently. Reject unsupported attributes.',
  'Review only the supplied items. Require direct product evidence for all explicit requirements.'
];

// Strip unknown fields before constructing any prompt. IDs are local to a page snapshot.
function normalize(input) {
  const {brief,candidates} = input || {};
  const text = (s,n) => typeof s === 'string' && s.trim() && s.length <= n;
  if (!text(brief,500) || !Array.isArray(candidates) || !candidates.length || candidates.length > 12)
    throw Error('Invalid review');
  const seen = new Set();
  const items = candidates.map(({id,title,unit}) => {
    if (!Number.isInteger(id) || id < 0 || id >= 12 || seen.has(id) || !text(title,180) || !text(unit,40))
      throw Error('Invalid candidate');
    seen.add(id);
    return {id,title,unit};
  });
  return {brief:brief.trim(),candidates:items};
}

function createEngine({request=fetch, now=Date.now, timeout=45000, cooldown=30000}={}) {
  const health = models.map(() => ({failures:0, retryAt:0}));
  const stats = {started:0, shared:0, busy:0, calls:0, failures:0, skipped:0};
  let active;
  async function review({brief,candidates}) {
    const ballots = [];
    const votes = new Map(candidates.map(c => [c.id,[]]));
    // Sequential calls limit peak memory on laptops. Never send one verdict to another model.
    for (const [i,model] of models.entries()) {
      const items = i < 2 ? candidates : candidates.filter(c => votes.get(c.id).length === 1);
      if (!items.length) break;
      const state = health[i];
      if (state.retryAt > now()) {
        stats.skipped++;
        ballots.push({model,status:'cooldown'});
        continue;
      }
      const start = now();
      stats.calls++;
      try {
        const matches = await shortlist(brief,items.map(c => ({...c,reasons:[]})),(url,options) => {
          const body = JSON.parse(options.body);
          body.model = model;
          body.messages[0].content += ' ' + guidance[i];
          return request(url,{...options,body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
        });
        state.failures = state.retryAt = 0;
        for (const match of matches) votes.get(match.id).push({model,evidence:match.evidence});
        ballots.push({model,status:'ok',ms:now()-start,reviewed:items.map(c=>c.id),matches:matches.map(m=>m.id)});
      } catch {
        stats.failures++;
        if (++state.failures >= 2) state.retryAt = now()+cooldown;
        ballots.push({model,status:'unavailable',ms:now()-start});
      }
    }
    const decisions = candidates.map(({id}) => {
      const support = votes.get(id);
      const reviews = ballots.filter(b => b.reviewed?.includes(id)).length;
      return {id,support,reviews,decision:support.length >= 2 ? 'suggest' :
        reviews < 2 || support.length ? 'manual' : 'no_match'};
    });
    return {decisions,ballots};
  }

  function run(input) {
    const data = normalize(input);
    const key = JSON.stringify(data);
    if (active) {
      if (active.key !== key) {
        stats.busy++;
        throw Object.assign(Error('Busy'),{status:429});
      }
      stats.shared++;
      return active.promise;
    }
    stats.started++;
    const promise = review(data).finally(()=>{ active = undefined; });
    active = {key,promise};
    return promise;
  }
  return {run,metrics:()=>({...stats,active:Boolean(active)})};
}
module.exports = {createEngine,normalize};
