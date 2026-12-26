'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useMarketplace } from '@/context/MarketplaceContext';
import { shortlist, evidence, validRanking } from '@/lib/sourcing';

const examples = [
  ['Print shop','Heavy black cotton T-shirts for screen printing','50','25000'],
  ['Kitchen','Stainless steel kitchen supplies','50','50000'],
  ['Footwear','Lightweight mesh running shoes','48','100000'],
];
const money = (amount:number) => '₹' + amount.toLocaleString('en-IN');

export default function Sourcing() {
  const { pools } = useMarketplace();
  const [brief,setBrief] = useState(examples[0][1]);
  const [qty,setQty] = useState('50');
  const [limit,setLimit] = useState('25000');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const [ranking,setRanking] = useState<{key:string,ids:string[]}>();
  const [comparison,setComparison] = useState<{key:string,ids:string[]}>();
  const worker = useRef<Worker|null>(null);
  const timer = useRef<number|undefined>(undefined);
  const [required,setRequired]=useState('');
  const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const must=required.split(',').map(normalize).filter(Boolean);
  const candidates=pools.filter(p=>must.every(term=>(' '+normalize(p.product?.title||'')+' ').includes(' '+term+' ')));
  const rows = shortlist(candidates, brief, Number(qty), Number(limit));
  const items = rows.filter(row=>!row.reasons.length).map(row=>({id:row.pool.id,passage:row.passage}));
  const key = JSON.stringify({brief,items,qty,limit,required});
  const ids = ranking?.key === key ? ranking.ids : undefined;
  const order = (id:string) => ids?.includes(id) ? ids.indexOf(id) : 100;
  if (ids) rows.sort((a,b)=>order(a.pool.id)-order(b.pool.id));

  const [local,enableLocal]=useState(false)
  const [reviewing,reviewingNow]=useState(false)
  const [votes,saveVotes]=useState<{key:string,labels:Record<string,string>}>()
  async function review(){
    if(!local||reviewing||!items.length)return
    reviewingNow(true)
    const candidates=rows.filter(r=>!r.reasons.length).map(({product},id)=>({id,title:product.title,unit:product.attributes.unit||'Units'}))
    const ids=rows.filter(r=>!r.reasons.length).map(r=>r.pool.id)
    try{
      const res=await fetch('http://127.0.0.1:8012/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brief,candidates}),signal:AbortSignal.timeout(120000)})
      if(!res.ok)throw Error()
      const {decisions}=await res.json()
      const labels:Record<string,string>={}
      if(!Array.isArray(decisions)||decisions.length!==ids.length)throw Error()
      for(const d of decisions){
        if(!Number.isInteger(d.id)||!ids[d.id]||labels[ids[d.id]]||!['manual','suggest','no_match'].includes(d.decision))throw Error()
        const title=candidates[d.id].title.toLowerCase()
        const evidence=d.support.filter((v:{evidence:string})=>v.evidence&&title.includes(v.evidence.toLowerCase()))
        labels[ids[d.id]]=d.decision==='suggest'&&new Set(evidence.map((v:{model:string})=>v.model)).size>=2?'Supported by '+evidence.map((v:{model:string})=>v.model).join(', '):d.decision==='no_match'?'No match':'Manual review needed'
      }
      saveVotes({key,labels})
    }catch{saveVotes({key,labels:Object.fromEntries(ids.map(id=>[id,'Local service unavailable. Check Ollama and the review server.']))})}
    finally{reviewingNow(false)}
  }
  const proof = ids && rows[0] ? evidence(brief,rows[0].passage) : undefined;

  function stop() {
    window.clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(()=>{
    enableLocal(['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='3000')
    const q=new URLSearchParams(location.search)
    if(q.get('q'))setBrief(q.get('q')!.slice(0,220))
    if(q.get('qty'))setQty(q.get('qty')!)
    if(q.get('budget'))setLimit(q.get('budget')!)
    return ()=>stop()
  },[]);
  function reset() {
    if (busy) stop();
    setBusy(false); setComparison(undefined); setRanking(undefined); setStatus('');
  }
  function run(second=false) {
    if (busy || items.length < 2 || !brief.trim()) return;
    stop();
    if (!second) setRanking(undefined);
    setComparison(undefined);
    const name=second?'Qwen2.5':'SmolLM2';
    setBusy(true); setStatus('Starting '+name+' in your browser…');
    const fail = (message:string) => {
      stop(); setBusy(false); setStatus(name+': '+message+(second?' Keeping the original ranking.':' Showing the price comparison.'));
    };
    try {
      const w = new Worker('/poolbuy-ranker.js',{type:'module'});
      worker.current = w;
      const watchProgress=()=>{
        window.clearTimeout(timer.current);
        timer.current=window.setTimeout(()=>{
          if(worker.current===w)fail('No progress for three minutes. Please retry when connected.');
        },180000);
      };
      watchProgress();
      w.onerror = ()=>{if(worker.current===w)fail('Could not start the browser model.')};
      w.onmessage = ({data})=>{
        if (worker.current !== w) return;
        if (data.status) { watchProgress(); return setStatus(name+' · '+data.status); }
        if (data.error) return fail(data.error);
        if (!validRanking(items.map(item=>item.id),data.ids)) return fail('Invalid model response.');
        stop();
        if(second){
          setComparison({key,ids:data.ids});
          setStatus(data.ids[0]===ids?.[0]?'Both models prefer the same offer. Verify its specifications.':'Models disagree on the top offer. Compare the evidence before choosing.');
          return setBusy(false);
        }
        setRanking({key,ids:data.ids}); setBusy(false);
        setStatus('Ranked by SmolLM2. Review the product details before choosing.');
      };
      w.postMessage({brief,items,engine:second?'qwen':'smol'});
    } catch { fail('This browser could not run the model.'); }
  }
  const input = 'block w-full mt-2 rounded-xl border border-slate-300 p-3 text-base font-normal text-slate-900';
  return <div className="mx-auto max-w-6xl px-4 py-10 text-slate-900">
    <Link href="/marketplace" className="text-sm font-semibold">← Marketplace</Link>
    <p className="mt-8 text-xs tracking-widest uppercase font-bold text-blue-800">PoolBuy / Sourcing lab</p>
    <h1 className="mt-2 text-4xl font-bold tracking-tight">Find a pool for your order</h1>
    <p className="mt-3 max-w-2xl text-slate-600">Check the total cost first. Then use a language model to rank the eligible sample offers by product fit.</p>
    <div className="mt-7 grid items-start gap-6 lg:grid-cols-5">
      <section className="rounded-2xl bg-white border border-slate-200 p-5 lg:col-span-2 space-y-5">
        <div className="flex flex-wrap gap-2">{examples.map(([label,text,count,amount])=>
          <button key={label} className="rounded-full bg-slate-100 px-3 py-2 text-xs font-semibold hover:bg-blue-100"
            onClick={()=>{reset();setRequired('');setBrief(text);setQty(count);setLimit(amount);}}>{label}</button>)}</div>
        <label className="block text-sm font-bold">What are you buying?
          <textarea className={input} value={brief} rows={3} maxLength={220}
            onChange={e=>{reset();setBrief(e.target.value);}} /></label>
        <label className="block text-sm font-bold">Required title phrases (optional)
          <input className={input} placeholder="e.g. cotton, 240 GSM" maxLength={100} value={required} onChange={e=>{reset();setRequired(e.target.value)}}/>
          <span className="block font-normal mt-2 text-slate-600">Separate phrases with commas. Every phrase must appear in the product title before AI ranking.</span>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-bold">Units<input type="number" min="1" max="100000" className={input}
            value={qty} onChange={e=>{reset();setQty(e.target.value);}}/></label>
          <label className="text-sm font-bold">Budget (₹)<input type="number" min="1" className={input}
            value={limit} onChange={e=>{reset();setLimit(e.target.value);}}/></label>
        </div>
        <p className="text-sm text-slate-600">Optional AI runs on this device. The first use downloads about 150 MB of model and runtime files. Your brief stays in the browser.</p>
        <button disabled={!busy && (items.length < 2 || !brief.trim())} onClick={busy?()=>{stop();setBusy(false);setStatus(ids?'Second opinion cancelled. Original ranking retained.':'Ranking cancelled.');}:()=>run()}
          className="w-full rounded-xl bg-slate-900 p-4 text-white font-semibold disabled:opacity-50">
          {busy?'Cancel AI ranking':'Rank with AI'}</button>
        {ids && !busy && <div className="rounded-xl bg-blue-50 p-4 space-y-2">
          <strong>Independent second opinion</strong>
          <p className="text-sm">Qwen2.5 0.5B compares the same offers on this device. First use downloads another 512 MB plus runtime files. Best on desktop with Wi-Fi.</p>
          <button className="outlineBtn" onClick={()=>run(true)}>Compare with Qwen</button>
        </div>}
        <Link className="block text-blue-700 font-semibold" href={'/groups?'+new URLSearchParams({q:brief,qty,budget:limit}).toString()}>Plan a group order with these details →</Link>
        {local&&<button className="outlineBtn" onClick={review} disabled={reviewing||!items.length}>{reviewing?'Reviewing…':'Get local Qwen, Llama & Gemma review'}</button>}
        <p role="status"  className="text-sm text-slate-600">{status || (!rows.length?'Check your quantity and budget or try another product keyword.':
          !items.length?'No eligible pools. Check the limits below.':items.length===1?'One eligible offer. No model comparison needed.':
          'Shortlisted by keyword relevance. AI compares descriptions and can miss requirements.')}</p>
      </section>
      <section className="lg:col-span-3 space-y-4">
        <h2 className="text-lg font-bold">{items.length} eligible · {rows.length} shortlisted from {pools.length}</h2>
        {items.length>0 && <details className="rounded-xl border bg-white p-4">
          <summary className="cursor-pointer font-bold">Review and export your shortlist</summary>
          <p className="text-sm my-3">Includes costs, literal evidence, missing terms and available model ranks. Check units, shipping and availability with the seller.</p>
          <button type="button" className="outlineBtn" onClick={()=>{
            const offers=rows.filter(r=>!r.reasons.length).map(r=>({
              code:r.pool.pool_code,title:r.product.title,unit:r.product.attributes.unit||'Units',
              estimateINR:r.amounts,listingEvidence:evidence(brief,r.passage),
              smolLM2:ids?ids.indexOf(r.pool.id)+1:null,
              qwen:comparison?.key===key?comparison.ids.indexOf(r.pool.id)+1:null
            }))
            const file=new Blob([JSON.stringify({demo:true,brief,requiredTitlePhrases:must,quantity:Number(qty),budgetINR:Number(limit),offers},null,2)],{type:'application/json'})
            const url=URL.createObjectURL(file)
            const a=document.createElement('a');a.href=url;a.download='PoolBuy-shortlist.json';a.click()
            setTimeout(()=>URL.revokeObjectURL(url),1500)
          }}>Download comparison JSON</button>
        </details>}
        {proof && <div className="rounded-2xl bg-slate-900 p-5 text-sm text-white space-y-2">
          <h3 className="font-bold text-base text-blue-200">{!proof.shared.length || proof.negative ?
            'Review required · no confirmed match' : 'What the first listing supports'}</h3>
          {proof.shared.length > 0 && <p>Words in the listing · {proof.shared.join(', ')}</p>}
          {!!proof.absent.length && <p>Not found verbatim · {proof.absent.join(', ')}</p>}
          {proof.negative && <p>Check exclusions manually. Ranking cannot enforce them.</p>}
          {!proof.shared.length && <p>No specific words overlap. The closest offer may be unrelated.</p>}
        </div>}
        {rows.map(({pool,product,reasons,amounts,details})=>
          <article key={pool.id} className={'rounded-2xl border p-5 '+(reasons.length?'bg-slate-50 border-slate-200':'bg-white border-emerald-200')}>
            {ids?.includes(pool.id) && comparison?.key===key && <p className="text-blue-800 font-bold mb-2">
              SmolLM2 #{ids.indexOf(pool.id)+1} · Qwen #{comparison.ids.indexOf(pool.id)+1}
            </p>}
            <div className="flex justify-between gap-3 text-sm font-semibold">
              <span className={reasons.length?'text-blue-800':'text-emerald-800'}>{reasons.length?reasons.join(' · '):
                ids?'AI rank '+(order(pool.id)+1):'Within budget'}</span>
              <span className="whitespace-nowrap">{money(amounts.totalAmount)}</span>
            </div>
            {votes?.key===key&&votes.labels[pool.id]&&<p className="text-blue-800">{votes.labels[pool.id]}</p>}
            <h3 className="mt-2 font-bold text-lg">{product.title}</h3>
            <p className="mt-1 text-sm text-slate-600">{details}</p>
            <p className="mt-2 text-sm">{qty} × {money(pool.current_tier_price)} + {money(amounts.platformFee)} fee + {money(amounts.gst)} GST</p>
            <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Check listing evidence</summary>
              <p className="mt-2">{product.description}</p>
              <p className="mt-2">{pool.pool_code} · {pool.reserved_qty} of {pool.moq} reserved · Minimum {pool.min_per_buyer}</p>
            </details>
            {!reasons.length && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Draft a seller request</summary>
              <textarea key={key} aria-label={'Quote request for '+product.title} className={input} rows={7} defaultValue={[
                'Please quote '+qty+' × '+product.title+' ('+pool.pool_code+').',
                'Buyer requirements: '+brief,
                'Please confirm '+(evidence(brief,[product.title,details,product.description].join(' ')).absent.join(', ')||'the exact specification')+'.',
                'Include the selling unit, available stock, shipping, GST, warranty, lead time and final delivered total.'
              ].join('\n')}/>
              <p>Edit and copy this draft. Nothing is sent automatically.</p>
            </details>}
            <Link className="inline-block mt-4 font-semibold text-sm underline underline-offset-4" href={'/product/'+product.id+'?qty='+qty}>Inspect product →</Link>
          </article>)}
        <p className="text-xs text-slate-600">Estimates use the demo’s current prices, 2% fee and listing-specific GST. Shipping and future tier discounts are excluded. A high rank is relative and does not guarantee a match.</p>
      </section>
    </div>
  </div>;
}
