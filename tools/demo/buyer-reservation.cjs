// Test the disposable Docker Compose store only. Never use an external URL.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {chromium} = require('playwright');
const origin = 'http://127.0.0.1:8309';
const url = route => origin + '/index.php?route=' + route + '&language=en-gb';

function sql(input) {
  assert.equal(process.env.POOLBUY_DISPOSABLE_TEST, '1');
  return execFileSync('docker', ['compose','-f','compose.demo.yaml','exec','-T','demo-db',
    'sh','-c','MYSQL_PWD="$MARIADB_PASSWORD" mariadb --batch --skip-column-names -u poolbuy_preview poolbuy_demo'],
    {input:input + ';\n', encoding:'utf8'}).trim();
}

async function exercise(browser, width, offset) {
  const page = await browser.newPage({viewport:{width,height:850}});
  page.setDefaultTimeout(10000);
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ?
    route.continue() : route.abort());
  const email = randomUUID() + '@example.invalid';
  const password = 'Sample1' + randomUUID();
  await page.goto(url('account/register'));
  const token = await page.locator('[name="pb_register_token"]').getAttribute('value');
  const registration = await page.request.post(url('extension/poolbuy/auth.register'), {form:{
    pb_register_token:token, customer_group_id:1, firstname:'Sample', lastname:'Buyer',
    email, telephone:'987654321' + offset, 'custom_field[29]':'Sample Shop', 'custom_field[30]':'47',
    address_1:'Example street', city:'Lucknow', zone_id:1, postcode:'226001',
    password, confirm_password:password, agree:1
  }});
  const result = await registration.json();
  assert.ok(result.redirect, 'Registration failed: ' + Object.keys(result.error || {}).join(','));
  const buyer = Number(sql("SELECT customer_id FROM oc_customer WHERE email='" + email + "'"));
  assert.ok(Number.isSafeInteger(buyer) && buyer > 0);
  const pool = Number(sql("SELECT pool_id FROM oc_poolbuy_pool WHERE status='active' AND date_start<=NOW() AND date_end>NOW() AND moq_target-reserved_qty>=min_qty_per_buyer ORDER BY pool_id LIMIT 1 OFFSET " + offset));
  assert.ok(Number.isSafeInteger(pool) && pool > 0);
  // Use only the test buyer for this pool. Seeded demand has no billable customer.
  sql('DELETE FROM oc_poolbuy_reservation WHERE customer_id=0 AND pool_id=' + pool);
  sql('UPDATE oc_poolbuy_pool SET reserved_qty=0, moq_target=min_qty_per_buyer WHERE pool_id=' + pool);
  const join = url('extension/poolbuy/join') + '&pool_id=' + pool;
  const where = ' WHERE customer_id=' + buyer + ' AND pool_id=' + pool;
  const count = () => Number(sql('SELECT COUNT(*) FROM oc_poolbuy_reservation' + where));
  const click = async selector => {
    const [response] = await Promise.all([
      page.waitForNavigation({waitUntil:'domcontentloaded'}),
      page.locator(selector).click()
    ]);
    assert.equal(response.status(), 200);
  };
  await page.goto(join);
  const quantity = Number(await page.locator('#pb-quantity').inputValue());
  assert.ok(quantity > 0);
  await click('form:has(#pb-quantity) button[type="submit"]');
  const review = 'button[name="step"][value="2"]';
  await click(review);
  const total = page.locator('#pb-form-step3 [name="reviewed_total"]');
  const oldTotal = Number(await total.inputValue());
  assert.ok(oldTotal > 0);
  assert.equal(await page.locator('[name="address_id"]:checked').count(), 1);

  // Simulate a seller changing all tiers while the buyer is on the shipping screen.
  sql('UPDATE oc_poolbuy_pool_tier SET price=price+1 WHERE pool_id=' + pool);
  await click('#pb-btn-join-continue');
  assert.equal(count(), 0);
  await page.getByText('The price or discount changed.', {exact:false}).waitFor();
  await click(review);
  assert.ok(Number(await total.inputValue()) > oldTotal);
  const form = await page.locator('#pb-form-step3').evaluate(el => Object.fromEntries(new FormData(el)));
  assert.equal(form.step, '3');
  await click('#pb-btn-join-continue');
  const reference = sql('SELECT reference FROM oc_poolbuy_reservation' + where + " AND status='confirmed' AND quantity=" + quantity);
  assert.match(reference, /^TX-[A-F0-9]+$/);
  await page.getByText(reference, {exact:true}).first().waitFor();
  const repeated = await page.request.post(join, {form});
  assert.equal(repeated.status(), 200);
  assert.ok((await repeated.text()).includes(reference));
  assert.equal(count(), 1);
  assert.equal(sql('SELECT COUNT(*) FROM oc_poolbuy_pool_event' + where + " AND type='reservation_added'"), '1');
  assert.equal(sql('SELECT COUNT(*) FROM oc_order WHERE customer_id=' + buyer), '0');
  console.log(width, 'buyer registration, changed total, confirmation, retry and order boundary passed');
  await page.close();
  return {pool, buyer, quantity};
}

async function convert(buyers) {
  const setting = key => sql("SELECT value FROM oc_setting WHERE store_id=0 AND `key`='" + key + "' LIMIT 1");
  assert.equal(setting('module_poolbuy_gateway'), 'mock');
  const token = setting('module_poolbuy_cron_token');
  assert.ok(token.length >= 32);
  const ids = buyers.map(row => row.pool).join(',');
  sql('UPDATE oc_poolbuy_pool SET date_end=NOW()-INTERVAL 1 SECOND WHERE pool_id IN (' + ids + ')');
  async function run() {
    const response = await fetch(url('extension/poolbuy/cron/poolbuy.run') + '&token=' + encodeURIComponent(token),
      {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200);
    const body = await response.text();
    if (!body.trim().startsWith('{')) {
      const diagnostic = body.match(/(?:Fatal error|Exception|Warning|Error):[^\n<]{1,140}/i);
      throw new Error('Lifecycle returned a non-JSON response: ' +
        (diagnostic?.[0] || 'unexpected document').replace(/[A-Za-z0-9]{24,}/g,'[redacted]'));
    }
    const summary = JSON.parse(body);
    assert.equal(summary.success, true);
    return summary.orders;
  }
  // A write failure must leave both commitments retryable and no partial orders.
  sql("CREATE TRIGGER test_history_failure BEFORE INSERT ON oc_order_history FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Simulated history failure'");
  try {
    assert.equal(await run(), 0, 'History failure must prevent conversion');
    for (const {buyer, pool} of buyers) {
      assert.equal(sql('SELECT COUNT(*) FROM oc_order WHERE customer_id=' + buyer), '0');
      assert.equal(sql("SELECT COUNT(*) FROM oc_poolbuy_reservation WHERE status='confirmed' AND order_id=0 AND customer_id=" + buyer + " AND pool_id=" + pool), '1');
      assert.equal(sql("SELECT COUNT(*) FROM oc_poolbuy_pool_event WHERE type='reservation_converted' AND pool_id=" + pool), '0');
    }
    assert.equal(sql('SELECT COUNT(*) FROM oc_poolbuy_payment'), '0');
    assert.equal(sql('SELECT COUNT(*) FROM oc_order_product'), '0');
  } finally {
    sql('DROP TRIGGER test_history_failure');
  }
  console.log('Simulated history failure rolled back both orders, product rows, events and payments');
  const first = await run();
  if (first !== buyers.length) {
    console.log('Pool state', sql('SELECT status,reserved_qty,moq_target FROM oc_poolbuy_pool WHERE pool_id IN (' + ids + ')'));
    console.log('Reservation state', sql('SELECT status,order_id FROM oc_poolbuy_reservation WHERE pool_id IN (' + ids + ')'));
  }
  assert.equal(first, buyers.length, 'Orders created on pool closure');
  assert.equal(await run(), 0, 'Retry must not create another order');
  for (const {pool, buyer, quantity} of buyers) {
    assert.equal(sql('SELECT status FROM oc_poolbuy_pool WHERE pool_id=' + pool), 'fulfilled');
    assert.equal(sql('SELECT COUNT(*) FROM oc_order WHERE customer_id=' + buyer), '1');
    const confirmed = sql("SELECT COUNT(*) FROM oc_poolbuy_reservation r " +
      "JOIN oc_order o ON o.order_id=r.order_id AND o.customer_id=r.customer_id " +
      "JOIN oc_order_product op ON op.order_id=o.order_id AND op.quantity=" + quantity + " " +
      "JOIN oc_poolbuy_payment pm ON pm.order_id=o.order_id AND pm.reservation_id=r.reservation_id " +
      "WHERE r.status='converted' AND pm.status='pending' AND pm.gateway='mock' " +
      "AND o.order_status_id>0 AND o.total>0 AND pm.amount=o.total " +
      "AND r.customer_id=" + buyer + " AND r.pool_id=" + pool);
    assert.equal(sql('SELECT COUNT(*) FROM oc_order_history h JOIN oc_order o ON o.order_id=h.order_id WHERE o.customer_id=' + buyer), '1');
    assert.equal(confirmed, '1', 'Expected one linked order, product and pending payment with matching totals');
  }
  console.log('Pool closure, order and mock payment reconciliation, and repeat run passed');
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const buyers = [await exercise(browser, 390, 0), await exercise(browser, 1440, 1)];
    await convert(buyers);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
