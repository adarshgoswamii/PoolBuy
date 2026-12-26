import Link from 'next/link'
export default function Guide(){
 return <div className="wrap py-10 space-y-6">
 <p className="kicker">PoolBuy guide</p><h1 className="headline">How group buying works</h1>
 <div className="grid md:grid-cols-2 gap-5">
 {[
 ['01 · Choose a product','Each wholesale offer sets a minimum order per buyer and a group target. Compare the unit, remaining capacity and tax rate before committing.'],
 ['02 · Check the estimate','The sourcing lab filters by quantity, availability and budget. The estimate includes the listed GST rate and a 2% platform fee. Freight is excluded. Optional AI ranks the shortlist. Verify the product evidence yourself.'],
 ['03 · Lock a maximum price','Select a variant and reserve units. Crossing a quantity tier lowers the price for all confirmed orders in that pool. Size supplements still apply. A full or closed pool stops accepting orders.'],
 ['04 · Try a local deal','Register interest by area, category and brand. Switch to seller to quote, then back to buyer to book. Simulate a refund or complete a direct purchase and download the sample receipt.']
 ].map(([name,body])=><section key={name} className="panel"><h2 className="font-bold text-xl mb-3">{name}</h2><p>{body}</p></section>)}
 </div>
 <p>The demo uses sample accounts and tab storage. Escrow, verification, invoices, taxes and settlements illustrate a workflow. No funds move and no supplier receives your details.</p>
 <div className="flex gap-3 flex-wrap"><Link className="cta" href="/marketplace">Browse products</Link><Link className="outlineBtn" href="/groups">Local deals</Link></div>
 </div>
}
