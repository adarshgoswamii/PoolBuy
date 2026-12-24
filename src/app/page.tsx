'use client'
import Link from 'next/link'
import {useMarketplace} from '@/context/MarketplaceContext'
import {Listings} from '@/components/Listing'
export default function Home(){
 const {pools,categories}=useMarketplace()
 return <>
 <section className="heroBlue"><div className="wrap grid lg:grid-cols-[1.5fr_1fr] items-center gap-10 py-12 lg:py-16">
 <div className="space-y-6"><p className="kicker">PoolBuy · B2B wholesale marketplace</p>
 <h1 className="font-extrabold text-[clamp(2rem,4vw,3.55rem)] leading-[1.1] tracking-tight text-[#102f58]">Direct Manufacturer Sourcing<br/><span className="text-blue-600">at True Factory Wholesale Prices</span></h1>
 <p className="text-lg max-w-xl text-slate-600">Combine orders with other buyers. See the price drop for everyone as your group reaches the next quantity tier.</p>
 <div className="flex gap-3 flex-wrap"><Link className="cta" href="/marketplace">Browse products →</Link><Link className="outlineBtn" href="/groups">Find local groups</Link></div>
 <p className="text-sm font-semibold text-blue-900">{pools.length} listings　 /　 {categories.length} departments　 /　 {categories.reduce((n,c)=>n+(c.subcategories?.length||0),0)} categories</p></div>
 <form className="panel space-y-4" action="/source">
 <p className="kicker">Request a quote · Demo</p><h2 className="text-2xl font-bold tracking-tight">Post Your Wholesale Requirement</h2>
 <label className="block text-sm font-semibold">Product details<textarea className="field mt-2" required name="q" maxLength={220} placeholder="Heavy black cotton T-shirts for printing"/></label>
 <div className="grid grid-cols-2 gap-3 text-sm font-semibold"><label>Quantity<input className="field mt-2" type="number" required min="1" max="100000" name="qty" defaultValue="50"/></label><label>Budget (₹)<input className="field mt-2" type="number" min="1" name="budget" required defaultValue="25000"/></label></div>
 <button className="cta">Compare with AI →</button> <button className="outlineBtn" formAction="/groups">Request offers</button>
 <p className="text-xs text-slate-500">Use sample details only. Requests stay in your demo session.</p></form>
 </div></section>
 <section className="wrap py-10"><div className="flex justify-between items-center mb-6"><h2 className="headline">Featured buying pools</h2><Link className="font-bold text-blue-700" href="/marketplace">View all →</Link></div><Listings items={pools.slice(0,8)}/></section></>
}
