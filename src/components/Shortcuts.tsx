'use client'
import Link from 'next/link'
import {useEffect,useState,useRef} from 'react'
import {ChevronDown,Heart,LayoutGrid,History} from 'lucide-react'
import {useMarketplace} from '@/context/MarketplaceContext'
import {useAuth} from '@/context/AuthContext'
import {money} from './Listing'

function read(key:string):string[]{
 try{
  const ids=JSON.parse(sessionStorage.getItem('pb:'+key)||'[]')
  if(Array.isArray(ids))return ids.filter(x=>typeof x==='string')
 }catch{}
 return []
}
function write(key:string,ids:string[]){
 try{sessionStorage.setItem('pb:'+key,JSON.stringify(ids));return true}catch{return false}
}
export function SaveProduct({id}:{id:string}){
 const [saved,set]=useState(false),[error,fail]=useState(false)
 useEffect(()=>{
   set(read('saved').includes(id))
   write('recent',[id,...read('recent').filter(x=>x!==id)].slice(0,10))
 },[id])
 return <button type="button" aria-pressed={saved} className="outlineBtn" onClick={()=>{
   const ids=read('saved').filter(x=>x!==id)
   if(write('saved',saved?ids:[id,...ids]))set(!saved)
   else fail(true)
 }}><Heart size={16} fill={saved?'currentColor':'none'}/>{error?'Storage unavailable':saved?'Saved to shortlist':'Save product'}</button>
}
const sections=[
 ['Buyers',['All products','/marketplace'],['AI comparison','/source'],['Request a quote','/groups'],['Orders & savings','/buyer/dashboard']],
 ['Group buying',['Shared registrations','https://poolbuy-production.up.railway.app/index.php?route=extension/poolbuy/nearby&language=en-gb'],['Nearby groups','/groups'],['Savings calculator','/groups#calculator'],['Track quotes & bookings','/groups#mine'],['How buying works','/protocol']],
 ['Sellers',['Manage wholesale pools','/seller/pools'],['Quote local buyers','/groups#mine']]
] as const
export default function Shortcuts(){
 const {categories,pools}=useMarketplace()
 const {switchRole}=useAuth()
 const [open,set]=useState(''),[ids,show]=useState<string[]>([])
 const wrap=useRef<HTMLDivElement>(null)
 useEffect(()=>{
   const close=(e:PointerEvent)=>{if(!wrap.current?.contains(e.target as Node))set('')}
   document.addEventListener('pointerdown',close)
   return ()=>document.removeEventListener('pointerdown',close)
 },[])
 return <div className="contents" ref={wrap} onKeyDown={e=>{
   if(e.key==='Escape'&&open){document.getElementById('pb-'+open)?.focus();set('')}
 }} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))set('')}}>
 {['Features','Categories','Saved','Recent'].map(label=><div key={label}>
 <button id={'pb-'+label} className="flex items-center gap-1 hover:text-blue-700" aria-expanded={open===label} onClick={()=>{
   set(label===open?'':label);show(read(label.toLowerCase()))
 }}>
 {label==='Categories'?<LayoutGrid size={16}/>:label==='Saved'?<Heart size={16}/>:label==='Recent'?<History size={16}/>:null}
 {label}<ChevronDown size={14}/></button>
 {open===label&&<div role="region" aria-label={label} className="absolute z-40 top-full left-0 right-0 bg-white p-5 rounded-xl shadow-xl border overflow-auto max-h-[55dvh]" onClick={e=>{if((e.target as HTMLElement).closest('a'))set('')}}>
 {label==='Categories'?<div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
 {categories.map(c=><Link key={c.id} prefetch={false} href={'/marketplace?category='+encodeURIComponent(c.id)} className="p-3 rounded-lg hover:bg-blue-50">{c.name} <span className="text-blue-700">→</span></Link>)}</div>:
 label==='Features'?<div className="grid sm:grid-cols-3 gap-5">{sections.map(([heading,...links])=><section key={heading}><h2 className="kicker mb-2">{heading}</h2>
 {links.map(([name,href])=><Link key={name} prefetch={false} className="block rounded-md py-2 hover:bg-blue-50" href={href} onClick={()=>switchRole(heading==='Sellers'?'seller':'buyer')}>{name}</Link>)}</section>)}</div>:
 <><p className="text-slate-600 mb-3">{ids.length?'Available in this tab':label==='Saved'?'Open a product and choose Save product.':'Your last ten viewed items will appear here.'}</p>
 {ids.map(id=>{const p=pools.find(x=>x.product_id===id);return p&&<Link key={id} className="flex justify-between gap-3 py-3 border-t hover:text-blue-700" href={'/product/'+id}>{p.product?.title}<span>{money(p.current_tier_price)}</span></Link>})}
 {ids.length>0&&<button className="outlineBtn" onClick={()=>{if(write(label.toLowerCase(),[]))show([])}}>Clear {label.toLowerCase()}</button>}</>}
 </div>}
 </div>)}
 </div>
}
