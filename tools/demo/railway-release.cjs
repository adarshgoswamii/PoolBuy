const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {chromium} = require('playwright');
const origin = 'http://127.0.0.1:8309';
const url = route => origin + '/index.php?route=' + route + '&language=en-gb';

async function test(browser) {
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ?
    route.continue() : route.abort());
  const api = page.request;
  const tokenUrl = url('extension/poolbuy/auth.buyerToken');
  const headers = {'X-PoolBuy-Request':'nearby'};
  assert.equal((await api.post(tokenUrl,{headers})).status(),403);
  assert.ok([403,404].includes((await api.get(origin + '/admin/')).status()));
  require('node:child_process').execFileSync(process.execPath,
    [require.resolve('../../backend/check-store.cjs'), '--release-local'], {stdio:'inherit'});
  const email = randomUUID() + '@example.invalid';
  const password = 'Sample1' + randomUUID();
  await page.goto(url('account/register'));
  const token = await page.locator('[name="pb_register_token"]').getAttribute('value');
  const registration = await page.request.post(url('extension/poolbuy/auth.register'), {form:{
    pb_register_token:token, customer_group_id:1, firstname:'Sample', lastname:'Buyer',
    email, telephone:'987654321' + 1, 'custom_field[29]':'Sample Shop', 'custom_field[30]':'47',
    address_1:'Example street', city:'Lucknow', zone_id:1, postcode:'226001',
    password, confirm_password:password, agree:1
  }});
  const result = await registration.json();
  assert.ok(result.redirect, 'Registration failed: ' + Object.keys(result.error || {}).join(','));

  assert.equal((await api.post(tokenUrl)).status(),403);
  async function issue() {
    const reply = await api.post(tokenUrl,{headers});
    assert.equal(reply.status(),200,'Session exchange');
    const jwt = (await reply.json()).access_token;
    assert.ok(jwt && jwt.split('.').length === 3);
    return {Authorization:'Bearer ' + jwt};
  }
  const group = {zone:'IN-226',item:'Tata',period:'now'};
  const act = (action,auth) => api.post(origin + '/api/v1/nearby/' + action,{headers:auth,data:group});
  assert.equal((await act('join',{})).status(),401);
  const auth = await issue();
  for (const [action, expected] of [['join',true],['status',true],['leave',false]]) {
    const res = await act(action,action==='status' ? await issue() : auth);
    assert.equal(res.status(),200,action);
    assert.equal((await res.json()).joined,expected,action);
  }
  console.log('Buyer session, signed membership, renewal, leave and admin denial passed');
}
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try { await test(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
