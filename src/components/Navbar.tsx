'use client'
import Shortcuts from './Shortcuts'
import Link from 'next/link'
import {Boxes, Search, MapPin, Sparkles, ShoppingBag} from 'lucide-react'
import {useAuth} from '@/context/AuthContext'
import {useMarketplace} from '@/context/MarketplaceContext'
export default function Navbar(){
 const {role,switchRole}=useAuth()
 const {categories,commitments}=useMarketplace()
 return <header className="bg-white border-b">
  <div className="bg-blue-700 text-white text-xs"><div className="wrap flex items-center justify-between gap-2 py-2">
   <Link href="/groups" className="flex items-center gap-1"><MapPin size={15}/> Find nearby buyers</Link>
   <label>Demo role <select className="bg-blue-700 font-bold" value={role} onChange={e=>switchRole(e.target.value as typeof role)}><option value="buyer">Buyer</option><option value="seller">Seller</option><option value="admin">Admin</option></select></label>
  </div></div>
  <div className="wrap flex flex-wrap items-center justify-between gap-4 py-4">
   <Link href="/" className="flex items-center text-2xl font-extrabold tracking-tight"><Boxes className="mr-2 text-blue-600" size={34}/>Pool<span className="text-blue-600">Buy</span></Link>
   <form action="/marketplace" className="flex border-2 border-blue-600 rounded-lg w-full order-last lg:order-none lg:flex-1 lg:max-w-2xl overflow-hidden">
    <select name="category" aria-label="Search department" className="hidden sm:block w-40 border-r bg-white px-2 text-sm"><option value="">All categories</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
    <input name="q" aria-label="Search products" className="flex-1 min-w-0 px-3 py-2" placeholder="Search products or SKU"/>
    <button className="bg-blue-600 px-4 text-white" aria-label="Search"><Search size={21}/></button>
   </form>
   <Link href={role==='buyer'?'/buyer/dashboard':role==='seller'?'/seller/pools':'/admin'} className="flex items-center gap-1 text-sm font-bold"><ShoppingBag size={18}/>{role==='buyer'?'Orders ('+commitments.length+')':role==='seller'?'Seller desk':'Admin desk'}</Link>
  </div>
  <nav className="wrap relative flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-semibold pb-4">
   <Shortcuts/><Link href="/marketplace">All products</Link><Link href="/source" className="flex items-center gap-1 text-blue-700"><Sparkles size={16}/>AI sourcing</Link><Link href="/groups">Local deals</Link><Link href="/groups#mine">My PoolBuy</Link><Link href="/protocol">How it works</Link>
  </nav>
 </header>
}
