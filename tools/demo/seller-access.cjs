// Disposable OpenCart demo only. Creates a temporary seller and a pending application.
const assert = require('node:assert/strict')
const {chromium} = require('playwright')
const {randomUUID} = require('node:crypto')
async function check() {
  const base = new URL(process.env.POOLBUY_URL || 'http://127.0.0.1:8309/')
  assert(['localhost','127.0.0.1'].includes(base.hostname))
  const url = route => new URL('index.php?route=' + route, base).href
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}})
    const status = url('extension/poolbuy/auth.application')
    await page.goto(status)
    await page.getByText('Track your application',{exact:true}).waitFor()
    assert.equal((await page.request.post(url('extension/poolbuy/auth.demoSeller'),{form:{nonce:'invalid'}})).status(),403)
    await page.goto(url('account/register'))
    const token = await page.locator('[name="pb_register_token"]').getAttribute('value')
    const password = 'Sample1' + randomUUID()
    const result = await page.request.post(url('extension/poolbuy/auth.register'),{form:{
      pb_register_token:token, customer_group_id:3, firstname:'Sample',lastname:'Studio',
      email: randomUUID()+'@example.invalid', telephone:'9876543210', 'custom_field[29]':'Sample Studio',
      'custom_field[30]':'47', 'custom_field[31]':'09AAAXX0000X1ZR',address_1:'Example street',
      city:'Lucknow',zone_id:1,postcode:'226001',password,confirm_password:password,agree:1
    }})
    assert.equal((await result.json()).application,true)
    await page.goto(status)
    await page.getByText('Account approval pending',{exact:true}).waitFor()
    const other = await browser.newPage()
    await other.goto(status)
    await other.getByText('Track your application',{exact:true}).waitFor()
    await page.getByRole('button',{name:/Log in as demo seller/}).click()
    await page.getByText(/Temporary demo seller/).waitFor()
    await page.goto(status)
    await page.getByText('Draft access only',{exact:true}).waitFor()
    assert.equal(await page.locator('form input[name="nonce"]').count(),0)
  } finally {await browser.close()}
}
check().catch(err=>{console.error(err);process.exitCode=1})
