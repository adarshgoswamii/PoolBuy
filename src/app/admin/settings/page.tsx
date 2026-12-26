'use client'
import {useState} from 'react'
import {useMarketplace} from '@/context/MarketplaceContext'
import {money} from '@/components/Listing'
export default function Settings(){
 const {pools,repricePool}=useMarketplace()
 const [subtotal,setSubtotal]=useState(10000)
 const [fee,setFee]=useState(2)
 const [tax,setTax]=useState(18)
 const [done,setDone]=useState(false)
 return <div className="space-y-5">
  <h1 className="headline">Demo settings</h1>
  <section className="panel space-y-4">
   <h2 className="text-lg font-bold">Compare fee and tax scenarios</h2>
   <p>Experiment with a sample order. Checkout always uses a 2% fee and the rate on the listing.</p>
   <label className="block">Order subtotal ₹<input type="number" min="0" className="field" value={subtotal} onChange={e=>setSubtotal(Math.max(0,+e.target.value))}/></label>
   <label className="block">Platform fee %<input type="number" min="0" max="100" className="field" value={fee} onChange={e=>setFee(Math.min(100,Math.max(0,+e.target.value)))}/></label>
   <label className="block">GST %<input type="number" min="0" max="100" className="field" value={tax} onChange={e=>setTax(Math.min(100,Math.max(0,+e.target.value)))}/></label>
   <strong className="block">Estimated total {money(subtotal+Math.round(subtotal*fee/100)+Math.round(subtotal*tax/100))}</strong>
  </section>
  <button className="cta" onClick={()=>{pools.forEach(p=>repricePool(p.id));setDone(true)}}>Recalculate pool prices</button>
  {done&&<p role="status">Checked {pools.length} pools against reserved quantities.</p>}
 </div>
}
