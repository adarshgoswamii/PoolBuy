'use client'
import {useEffect,useState} from 'react'
import {money} from '@/components/Listing'
import {useAuth} from '@/context/AuthContext'
import Link from 'next/link'

const areas=['Lucknow · 226001','Chennai · 600001','Bengaluru · 560001','Delhi · 110001','Mumbai · 400001']
const types=['Cars','Bikes','Groceries','Electronics','Home appliances','Furniture','Land','Rooftop solar','Flights','Group passes','Custom wholesale']
const phases=['Registered','Offer received','Spot booked','Purchased','Refunded','Withdrawn']
type Entry={id:string,area:string,kind:string,brand:string,model:string,qty:number,budget:number,time:string,finance:string,stage:number,count:number,discount:number,bonus:string,alerts:boolean}
const key='poolbuy-local-v1'
const clean=(s:string)=>s.toLowerCase().trim().replace(/\s+/g,' ')
const savings=(budget:number,count:number,category:string)=>category==='Cars'?Math.min(budget,count>=10?25000:count>=6?20000:count>=5?15000:0):Math.round(budget*Math.min(15,count<5?0:5+Math.floor((count-5)/2))/100)
export default function Groups(){
 const {role,switchRole}=useAuth()
 const [list,L]=useState<Entry[]>([]),[area,A]=useState(areas[0]),[kind,K]=useState(types[0]),[brand,B]=useState('Tata'),[model,M]=useState(''),[budget,P]=useState(800000),[qty,Q]=useState(1),[size,S]=useState(5),[ta,T]=useState(false),[msg,F]=useState('')
 const t=(en:string,tm:string)=>ta?tm:en
 useEffect(()=>{
  try{L(JSON.parse(sessionStorage.getItem(key)||'[]'))}catch{}
  const q=new URLSearchParams(location.search)
  if(areas.includes(q.get('area')!))A(q.get('area')!)
  if(types.includes(q.get('kind')!))K(q.get('kind')!)
  if(q.has('brand'))B(q.get('brand')!.slice(0,48))
  if(q.has('q')){M(q.get('q')!.slice(0,220));K('Custom wholesale');B('Any supplier')}
  if(q.has('qty'))Q(Number(q.get('qty')))
  if(q.has('budget'))P(Number(q.get('budget')))
  if(location.hash==='#mine')requestAnimationFrame(()=>document.getElementById('mine')?.scrollIntoView())
 },[])
 function save(next:Entry[],message:string){
  L(next);F(message)
  try{sessionStorage.setItem(key,JSON.stringify(next))}catch{F('Storage unavailable. Keep this page open.')}
 }
 function update(r:Entry,changes:Partial<Entry>){
  save(list.map(a=>a.id===r.id?{...a,...changes}:a),changes.stage!==undefined?phases[changes.stage]:'Alert preferences saved')
 }
 const same=(r:Entry)=>r.area===area&&r.kind===kind&&clean(r.brand)===clean(brand)&&r.stage<4
 const existing=list.some(same)
 const count=4+Number(existing)
 function invite(r:Entry){return location.origin+'/groups?'+new URLSearchParams({area:r.area,kind:r.kind,brand:r.brand})}
 return <div className="wrap py-9 space-y-6">
 <div className="flex items-center justify-between gap-2"><h1 className="headline">{t('Buy together nearby','அருகில் சேர்ந்து வாங்கலாம்')}</h1><button className="outlineBtn" onClick={()=>T(!ta)}>{ta?'English':'தமிழ்'}</button></div>
 <p>{t('Explore a 5 km sample group by area, category and brand. Different models can join. Four nearby buyers are simulated for each scenario.','ஒரே பகுதி, வகை மற்றும் பிராண்டில் வெவ்வேறு மாடல்களை வாங்கலாம். 5 கி.மீ. எல்லைக்குள் நான்கு மாதிரி வாங்குபவர்கள் உள்ளனர்.')}</p>
 <p className="text-sm text-blue-800">Interactive simulation · This tab only · No live dealers, payment collection or messages. Use sample details.</p>
 <div className="grid md:grid-cols-2 gap-6 items-start">
 <form className="panel space-y-4" onSubmit={e=>{
   e.preventDefault()
   if(existing||!brand.trim()||!model.trim())return F('Enter a distinct brand and product.')
   const data=new FormData(e.currentTarget)
   save([{id:crypto.randomUUID(),area,kind,brand:brand.trim(),model:model.trim(),budget,qty,time:String(data.get('flight')||data.get('time')),finance:String(data.get('finance')),count:5,stage:0,discount:0,bonus:'',alerts:true},...list],'Group unlocked. Switch to seller to submit a quote.')
   document.getElementById('mine')?.scrollIntoView()
 }}>
 <h2 className="text-xl font-bold">{t('Plan a purchase','வாங்கும் திட்டம்')}</h2>
 <div className="flex flex-wrap gap-2">
 {([['Cars','Hyundai','Creta',1100000,1],['Cars','Tata','Nexon',800000,1],['Home appliances','LG','1.5 ton AC',35000,1],['Group passes','Sample clinic','Family dental check-up',2500,5],['Flights','Any airline','Lucknow to Delhi',12000,2]] as const).map(([category,supplier,product,amount,quantity])=>
 <button type="button" className="rounded-full bg-blue-50 text-blue-800 px-3 py-2 text-sm" key={product} onClick={()=>{K(category);B(supplier);M(product);P(amount);Q(quantity);S(5);F('')}}>{product}</button>)}
 </div>
 <label className="block">{t('Area / PIN','பகுதி')}<select className="field" value={area} onChange={e=>A(e.target.value)}>{areas.map(x=><option key={x}>{x}</option>)}</select></label>
 <label className="block">{t('Category','வகை')}<select className="field" value={kind} onChange={e=>{K(e.target.value);B('');M('')}}>{types.map(x=><option key={x}>{x}</option>)}</select></label>
 <label className="block">{t('Brand or supplier','பிராண்ட்')}<input className="field" maxLength={48} required value={brand} onChange={e=>B(e.target.value)}/></label>
 <label className="block">{t('Model or requirement','மாடல் அல்லது தேவை')}<input className="field" maxLength={220} required value={model} onChange={e=>M(e.target.value)}/></label>
 <button className="text-blue-700 text-sm" type="button" onClick={()=>{if(!brand.trim())B('Any supplier');M('Open to suggestions')}}>Not decided yet</button>
 {kind==='Flights'&&<label className="block">Approximate departure<input className="field" name="flight" type="date" required min={new Date().toISOString().slice(0,10)}/></label>}
 <div className="grid grid-cols-2 gap-3"><label>{t('Budget ₹','பட்ஜெட் ₹')}<input className="field" type="number" required min={100} max={1000000000} value={budget||''} onChange={e=>P(+e.target.value)}/></label><label>{kind==='Flights'?'Travellers':t('Quantity','எண்ணிக்கை')}<input className="field" type="number" min={1} required max={100000} value={qty||''} onChange={e=>Q(+e.target.value)}/></label></div>
 <div className="grid grid-cols-2 gap-3"><label>{t('When','எப்போது')}<select className="field" name="time"><option>This week</option><option>This month</option><option>Within 90 days</option><option>3–6 months</option><option>Just exploring</option></select></label><label>{t('Payment','பணம்')}<select name="finance" className="field"><option>Direct</option><option>Finance needed</option></select></label></div>
 <button className="cta" disabled={existing||!brand.trim()||!model.trim()}>{existing?t('Already registered','பதிவு செய்யப்பட்டது'):t('Register interest','பதிவு செய்க')}</button>
 </form>
 <div className="space-y-5">
 <section className="panel space-y-4"><p className="kicker">{t('Nearby demand','அருகிலுள்ள தேவை')}</p><h2 className="headline">{brand.trim()?count:0} / 5 · {kind}</h2>
 <p>{area} · {brand}</p><div className="h-2 bg-blue-100 rounded-full"><div className="bg-blue-600 rounded-full h-full" style={{width:brand.trim()?count*20+'%':0}}/></div>
 <p>{existing?'Group unlocked':t('Join as the fifth buyer to request a dealer offer.','ஐந்தாவது வாங்குபவராக சேரவும்.')}</p></section>
 <section id="calculator" className="panel space-y-4"><h2 className="text-xl font-bold">{t('Savings calculator','சேமிப்பு கணக்கீடு')}</h2>
 <label className="block">{size} {t('buyers','வாங்குபவர்கள்')}<input type="range" min="1" max="30" className="block w-full my-4" value={size} onChange={e=>S(+e.target.value)}/></label>
 <p className="headline text-blue-700">{money(savings(budget,size,kind))} {t('saved','சேமிப்பு')}</p><p>{money(budget-savings(budget,size,kind))} {t('estimated total','மதிப்பீடு')}</p>
 {kind==='Cars'?<div className="space-y-2"><p>Sample car offer per buyer</p><ol className="list-disc pl-5"><li>5 buyers · ₹15,000 off</li><li>6 buyers · ₹20,000 off</li><li>10 buyers · ₹25,000 off and accessories</li></ol><strong>{size<5?5-size+' more to unlock savings':size<6?'One more buyer adds up to ₹5,000':size<10?10-size+' more to unlock accessories':'Accessories unlocked'}</strong><small className="block">Illustration only. No dealer commitment.</small></div>:<small>Illustrative discount starts at 5% for five buyers and rises by one point per two additional buyers, up to 15%. Seller quotes are separate.</small>}</section>
 </div></div>
 <div className="flex flex-wrap gap-4 text-sm font-bold text-blue-700">
 <a href="https://poolbuy-production.up.railway.app/index.php?route=extension/poolbuy/nearby&language=en-gb">Open shared registrations →</a>
 <Link href={'/source?'+new URLSearchParams({q:model.slice(0,220),qty:String(qty),budget:String(budget)}).toString()}>Check wholesale offers with AI →</Link>
 </div>
 <section id="mine" className="space-y-4 scroll-mt-4"><div className="flex flex-wrap justify-between gap-3"><h2 className="headline">My PoolBuy</h2><button className="outlineBtn" onClick={()=>switchRole(role==='seller'?'buyer':'seller')}>{role==='seller'?'Switch to buyer':'Switch to seller'}</button></div>
 <p role="status">{msg||(!list.length?'Your registrations and in-app alerts will appear here.':'')}</p>
 {list.map(r=>{
 const saving=Math.round(r.budget*r.discount/100),total=r.budget-saving,deposit=Math.min(500,Math.round(total*.01)),seller=role==='seller'
 return <article key={r.id} className="panel space-y-4">
 <p className="kicker">{r.area} · {r.count} buyers · {phases[r.stage]}</p>
 <h3 className="text-xl font-bold">{r.brand} · {r.model}</h3>
 <p>{r.kind} · {r.qty} units · {money(r.budget)} · {r.time} · {r.finance}</p>
 {r.alerts&&r.stage===1&&<p className="text-blue-700">New dealer offer available. Review the terms below.</p>}
 {r.discount>0&&<p>Demo dealer · {r.discount}% off · Save {money(saving)} · Total {money(total)} · {r.bonus}</p>}
 {seller&&r.stage===0&&<form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);update(r,{stage:1,discount:Number(data.get('discount')),bonus:String(data.get('bonus'))})}}>
 <label>Discount %<input className="field" name="discount" type="number" required min={1} max={75} defaultValue={8}/></label><label>Extras<input className="field" name="bonus" maxLength={80} defaultValue="Free delivery"/></label><button className="cta">Submit offer</button></form>}
 {seller&&r.stage===3&&<p>Demo seller fee on completed sale · {money(Math.round(total*.02))} (2%)</p>}
 {r.stage===2&&<p>Deposit {money(deposit)} credited · Pay {money(total-deposit)} directly to dealer on completion.</p>}
 {r.stage===4&&<p>Group cancelled · {money(deposit)} refunded in simulation.</p>}
 <div className="flex flex-wrap gap-3">
 {!seller&&r.stage===1&&<button className="cta" onClick={()=>update(r,{stage:2})}>Book spot · {money(deposit)} demo</button>}
 {!seller&&r.stage===2&&<button className="cta" onClick={()=>update(r,{stage:3})}>Confirm demo purchase</button>}
 {r.stage===2&&<button className="outlineBtn" onClick={()=>update(r,{stage:4})}>Simulate group failure &amp; refund</button>}
 {r.stage===3&&<a className="cta" download="PoolBuy-demo.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(['Demo purchase receipt · No tax validity',r.id,r.brand,r.model,r.qty+' units','Total '+money(total),'Spot credit '+money(deposit),'Dealer balance paid '+money(total-deposit),r.bonus,'Request the original invoice and warranty from the dealer.'].join('\n'))}>Download demo receipt</a>}
 {!seller&&r.stage<2&&<button className="outlineBtn" onClick={()=>update(r,{stage:5})}>Withdraw</button>}
 {r.stage<3&&<><button className="outlineBtn" onClick={()=>update(r,{alerts:!r.alerts})}>{r.alerts?'Mute alerts':'Enable alerts'}</button>
 <button className="outlineBtn" onClick={async()=>{const url=invite(r);try{await navigator.clipboard.writeText(url);F('Invitation link copied')}catch{F(url)}}}>Copy invitation</button>
 <a className="outlineBtn" href={'mailto:?subject=PoolBuy&body='+encodeURIComponent('/groups?'+new URLSearchParams({area:r.area,kind:r.kind,brand:r.brand}))} onClick={e=>{e.currentTarget.href='mailto:?subject=PoolBuy&body='+encodeURIComponent(invite(r))}}>Email</a>
 <button className="outlineBtn" onClick={()=>window.open('https://wa.me/?text='+encodeURIComponent(invite(r)),'_blank','noopener,noreferrer')}>WhatsApp</button></>}
 </div></article>})}</section>
 <details className="panel"><summary className="font-bold cursor-pointer">How do payment and warranty work?</summary><p className="my-4">In a real purchase, verify dealer authorization, request the manufacturer warranty and original invoice, and pay the dealer directly. This walkthrough only simulates the booking, refund and seller commission.</p><Link className="text-blue-700" href="/protocol">Wholesale rules →</Link></details>
 </div>
}
