'use client'
import {SaveProduct} from '@/components/Shortcuts'
import Link from 'next/link'
import {use,useState} from 'react'
import {useMarketplace} from '@/context/MarketplaceContext'
import {Photo,money} from '@/components/Listing'
import {variants,premium} from '@/lib/catalog'
import {compareOffers,quote} from '@/lib/sourcing'
export default function Detail({params,searchParams}:{params:Promise<{id:string}>,searchParams:Promise<{qty?:string}>}){
 const {id}=use(params), {qty}=use(searchParams)
 const {pools}=useMarketplace()
 const p=pools.find(x=>x.product_id===id)
 const [options,set]=useState<Record<string,string>>({})
 const [n,N]=useState(Number(qty)||p?.min_per_buyer||1)
 if(!p?.product)return <Link className="wrap block py-16" href="/marketplace">Listing unavailable · Browse active products →</Link>
 const a=p.product,extra=premium(options.Size),price=p.current_tier_price+extra
 const reason=compareOffers([p],n,Number.MAX_SAFE_INTEGER)[0]?.reasons.join(', ')??'Enter a whole quantity'
 const total=quote(n,price,p.gstRate)
 return <section className="wrap py-8 space-y-6">
 <Link href="/marketplace" className="text-blue-700">← All products</Link>
 <div className="grid lg:grid-cols-2 items-start gap-7">
 <div className="panel space-y-4"><Photo pool={p}/><SaveProduct id={id}/><p className="kicker">{a.sku||p.pool_code} · {a.attributes.category||'Wholesale'}</p><p>{a.description}</p><p>{p.seller?.company_name} · Demo supplier</p>
 <Link className="outlineBtn" href={'/source?'+new URLSearchParams({q:a.title,qty:String(n),budget:String(Math.max(1,total.totalAmount))})}>Compare alternatives with AI</Link></div>
 <form action={'/join/'+p.id} className="panel space-y-5">
 <p className="kicker">{p.reserved_qty} of {p.moq} reserved · {p.status}</p><h1 className="headline">{a.title}</h1>
 <p><b className="text-2xl text-blue-700">{money(price)}</b> per unit before taxes · {a.attributes.unit||'Units'}</p>
 <div>{p.tiers?.filter(t=>t.min_qty<=p.moq).map(t=><div key={t.id} className="flex justify-between py-2 border-b"><span>{Math.max(t.min_qty,p.min_per_buyer)}+ pooled units</span><strong>{money(t.unit_price+extra)}</strong></div>)}</div>
 {Object.entries(variants[id]||{}).map(([k,list])=><label key={k} className="block">{k}<select className="field" name={k} onChange={e=>set({...options,[k]:e.target.value})}>{list.map(v=><option key={v} value={v}>{v}{premium(v)?' + ₹'+premium(v):''}</option>)}</select></label>)}
 <label className="block">Quantity · Min {p.min_per_buyer}, available {p.moq-p.reserved_qty}<input className="field" type="number" name="qty" required value={n||''} onChange={e=>N(Number(e.target.value))}/></label>
 {reason?<p role="status">{reason}</p>:<p>Estimate with 2% fee and {p.gstRate??18}% GST · <b>{money(total.totalAmount)}</b></p>}
 <button className="cta" disabled={!!reason}>Join pool →</button>
 </form></div></section>
}
