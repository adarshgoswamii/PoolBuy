// Module worker. Lazy download, no generation or tools. Score each catalog passage
// by the mean log probability of the same buyer query conditioned on that passage.
let model, tokenizer, Tensor;
async function load(engine) {
  if (model) return;
  const runtime = await import(
    'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js'
  );
  const {AutoTokenizer, AutoModelForCausalLM, env} = runtime;
  Tensor = runtime.Tensor;
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  const repo = engine === 'qwen' ? 'onnx-community/Qwen2.5-0.5B-Instruct' : 'HuggingFaceTB/SmolLM2-135M-Instruct';
  tokenizer = await AutoTokenizer.from_pretrained(repo);
  model = await AutoModelForCausalLM.from_pretrained(repo,{
    device:'wasm',dtype:'q8',
    progress_callback: p => {
      if (p.status === 'progress' && p.file.endsWith('.onnx') && p.total > 0)
        postMessage({status:'Loading model · ' + Math.round(p.loaded * 100 / p.total) + '%'});
    }
  });
}

async function score(passage, query) {
  const context = tokenizer.encode('Product: ' + passage + '\nBuyer request:',{add_special_tokens:false}).slice(0,192);
  const tokens = [...context, ...query];
  const tensor = ids => new Tensor('int64', BigInt64Array.from(ids,BigInt), [1,ids.length]);
  const out = await model({input_ids:tensor(tokens), attention_mask:tensor(tokens.map(()=>1))});
  try {
    const [batch,seq,vocab] = out.logits.dims;
    if (batch !== 1 || seq !== tokens.length || !query.length) throw Error('Invalid output');
    const logits = out.logits.data;
    let sum = 0;
    for (let t=context.length;t<seq;t++) {
      const offset = (t-1)*vocab;
      let max = -Infinity, mass = 0;
      for (let j=0;j<vocab;j++) max = Math.max(max,logits[offset+j]);
      for (let j=0;j<vocab;j++) mass += Math.exp(logits[offset+j]-max);
      sum += logits[offset+tokens[t]] - max - Math.log(mass);
    }
    if (!Number.isFinite(sum)) throw Error('Invalid score');
    return sum / query.length;
  } finally {
    for (const tensor of Object.values(out)) tensor?.dispose?.();
  }
}

self.onmessage = async ({data:{brief,items,engine}}) => {
  try {
    await load(engine);
    const query = tokenizer.encode(' ' + brief.trim(),{add_special_tokens:false});
    if (query.length > 80) return postMessage({error:'Shorten the request to a single product description.'});
    const ranked = [];
    for (const {id,passage} of items) {
      postMessage({status:'Comparing offer ' + (ranked.length+1) + ' of ' + items.length});
      ranked.push({id,value:await score(passage,query)});
    }
    postMessage({ids:ranked.sort((a,b)=>b.value-a.value).map(r=>r.id)});
  } catch (error) {
    console.warn('Ranking failed',String(error).split('?')[0].slice(0,180));
    postMessage({error:'The model could not load or run. Check your connection and available memory.'});
  }
};
