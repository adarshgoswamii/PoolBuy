import type {Pool} from '@/lib/supabase/types'
import Link from 'next/link'
import {Package} from 'lucide-react'
export const money=(n:number)=>'₹'+n.toLocaleString('en-IN',{maximumFractionDigits:2})
export function Photo({pool}:{pool:Pool}){
 const p=pool.product!
 return <div className="aspect-[5/4] bg-blue-50 flex flex-col gap-2 justify-center items-center text-center text-blue-900 overflow-hidden">
 {p.images[0]?<img src={p.images[0]} alt={p.title} loading="lazy" className="w-full h-full object-contain bg-white"/>:<><Package size={44} strokeWidth={1.25}/><b className="px-3">{p.attributes.category||'New listing'}</b><small>{p.sku}</small></>}
 </div>
}
export function Listings({items}:{items:Pool[]}){
 return <div className="grid sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5">{items.map(p=>
 <Link key={p.id} prefetch={false} href={'/product/'+p.product_id} className="bg-white border rounded-2xl overflow-hidden hover:shadow-lg hover:border-blue-400 transition flex flex-col">
 <Photo pool={p}/><div className="p-5 flex flex-col flex-1 gap-3">
 <small className="font-semibold text-blue-700">{p.product?.attributes.category||'Seller listing'}</small>
 <h3 className="font-bold leading-snug flex-1">{p.product?.title}</h3>
 <p><b className="text-xl">{money(p.current_tier_price)}</b> · Min {p.min_per_buyer} {p.product?.attributes.unit}</p>
 <div className="h-1.5 bg-blue-100 rounded-full overflow-hidden"><div className="bg-blue-600 h-full" style={{width:100*p.reserved_qty/p.moq+'%'}}/></div>
 <div className="flex justify-between text-sm">{p.reserved_qty} / {p.moq} reserved <b className="text-blue-700">{p.status==='active'?'View →':p.status}</b></div>
 </div></Link>)}</div>
}
