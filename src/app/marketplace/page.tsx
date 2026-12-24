'use client'
import {useMarketplace} from '@/context/MarketplaceContext'
import {variants} from '@/lib/catalog'
import {Listings} from '@/components/Listing'
import {useSearchParams} from 'next/navigation'
import {Suspense,useState} from 'react'
import Link from 'next/link'
export default function Market(){return <Suspense fallback={<p>Loading catalog…</p>}><Browser/></Suspense>}
function Browser(){const params=useSearchParams();return <Catalog key={params.toString()} q={params.get('q')||''} category={params.get('category')||''}/>}
function Catalog({q,category}:{q:string,category:string}){
 const {categories,pools}=useMarketplace()
 const [dept,D]=useState(categories.find(c=>[c.slug,c.id].includes(category))?.id||'')
 const [sub,S]=useState(''),[query,Q]=useState(q),[limit,L]=useState(''),[sort,T]=useState('Featured'),[count,C]=useState(16)
 const words=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
 const [selected,select]=useState<Record<string,string>>({})
 const filters=categories.flatMap(c=>c.subcategories||[]).find(c=>c.id===sub)?.filter_schema.filters||[]
 const items=pools.filter(p=>{
 const a=p.product
 return a?.is_active&&filters.every(f=>!selected[f.key]||String(a.attributes[f.key])===selected[f.key]||variants[a.id]?.[f.label]?.includes(selected[f.key]))&&a.is_approved&&(!dept||dept===a.category_id)&&(!sub||sub===a.subcategory_id)&&(!limit||p.current_tier_price<=Number(limit))&&words(query).split(' ').every(w=>words([a.title,a.sku,a.attributes.category,a.description].join(' ')).includes(w))
 })
 if(sort==='Lowest price')items.sort((a,b)=>a.current_tier_price-b.current_tier_price)
 if(sort==='Highest price')items.sort((a,b)=>b.current_tier_price-a.current_tier_price)
 if(sort==='Almost full')items.sort((a,b)=>b.reserved_qty/b.moq-a.reserved_qty/a.moq)
 return <section className="wrap space-y-6 py-8">
 <div className="flex justify-between items-center gap-3 flex-wrap"><div><p className="kicker mb-2">Wholesale marketplace</p><h1 className="headline">{items.length} {items.length===1?'product':'products'}</h1></div><Link className="cta" href={'/source?q='+encodeURIComponent(query)}>Compare with AI →</Link></div>
 <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
 <input className="field" aria-label="Filter products" placeholder="Product or SKU" value={query} onChange={e=>Q(e.target.value)}/>
 <select className="field" aria-label="Department" value={dept} onChange={e=>{D(e.target.value);S('');select({})}}><option value="">All departments</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
 <select className="field" aria-label="Category" value={sub} onChange={e=>{S(e.target.value);select({})}}><option value="">All categories</option>{categories.filter(c=>!dept||c.id===dept).flatMap(c=>c.subcategories||[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
 <input className="field" aria-label="Maximum price" type="number" placeholder="Max unit price ₹" min="1" value={limit} onChange={e=>L(e.target.value)}/>
 <select className="field" aria-label="Sort results" value={sort} onChange={e=>T(e.target.value)}>{['Featured','Lowest price','Highest price','Almost full'].map(s=><option key={s}>{s}</option>)}</select></div>
 {filters.map(f=><label className="block" key={f.key}>{f.label}<select className="field" value={selected[f.key]||''} onChange={e=>select({...selected,[f.key]:e.target.value})}><option value="">Any</option>{f.options.map(o=><option key={o}>{o}</option>)}</select></label>)}
 {!items.length&&<button className="outlineBtn" onClick={()=>{Q('');D('');S('');L('');select({})}}>No matches · Clear filters</button>}
 <Listings items={items.slice(0,count)}/>{count<items.length&&<button className="cta" onClick={()=>C(count+24)}>Show more products</button>}
 </section>
}
