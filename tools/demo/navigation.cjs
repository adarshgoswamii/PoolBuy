const {chromium}=require('playwright')
const assert=require('node:assert/strict')
async function test(){
 const origin='http://127.0.0.1:8309'
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
 try {
  await require('./nearby.cjs')(origin)
  for(const width of [375,1440]){
   const page=await browser.newPage({viewport:{width,height:850}})
   page.setDefaultTimeout(7000)
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
   await page.goto(origin)
   const menu=page.locator('#pb-features')
   await menu.click()
   const links=page.locator('#pb-feature-wrap a')
   assert.ok(await links.count()>=8)
   assert.ok(await links.first().isVisible())
   const bounds=await links.first().boundingBox()
   assert.ok(bounds.x>=-1&&bounds.x+bounds.width<=width+1,'Features menu fits viewport')
   await links.first().click()
   await page.locator('#pb-sourcing details[open]').waitFor()
   assert.ok(await page.locator('#pb-pool-list [data-pb-title]').count()>0,'INR offers available')
   await page.getByText('Check limits only',{exact:true}).click()
   await page.locator('#pb-sourcing #offers section').first().waitFor()
   assert.ok((await page.request.get(origin+'/extension/poolbuy/catalog/view/javascript/poolbuy-ranker.js')).ok())
   await page.goto(origin+'/index.php?route=product/product&product_id=42')
   await page.getByText('Request a quote for this product →').click()
   await page.locator('#rfq-product').waitFor()
   assert.match(await page.locator('#rfq-product').inputValue(),/240 GSM/i)
   assert.equal(await page.locator('#pb-feature-wrap a[href*="product_id=42"]').count(),1)
   await page.close()
   console.log('Features navigation and sourcing passed at',width)
  }
 } finally { await browser.close() }
}
test().catch(e=>{console.error(e);process.exitCode=1})
