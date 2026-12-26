<?php
// Test on the disposable store only. Roll back every change to the fixture.
if (PHP_SAPI !== 'cli') exit(1);
date_default_timezone_set("UTC");
require __DIR__ . '/../../upload/config.php';
if (DB_DATABASE !== 'poolbuy_demo' || !in_array(DB_HOSTNAME,['demo-db','127.0.0.1'],true)) exit(1);
require DIR_SYSTEM.'library/db.php';
require DIR_SYSTEM.'library/db/mysqli.php';
require DIR_EXTENSION.'poolbuy/system/library/default_pool.php';
$db = new Opencart\System\Library\DB('mysqli',DB_HOSTNAME, DB_USERNAME, DB_PASSWORD, DB_DATABASE, DB_PORT);
function checkDemo(bool $ok,string $name): void {
    if (!$ok) throw new RuntimeException($name);
    echo "PASS $name\n";
}
$db->query('START TRANSACTION');
try {
    $query=$db->query("SELECT p.product_id, p.minimum, p.price, pool.pool_id, pool.reserved_qty FROM oc_product p
        LEFT JOIN oc_poolbuy_pool pool ON pool.product_id=p.product_id AND pool.status='active' AND pool.date_start<=NOW() AND pool.date_end>NOW() WHERE p.status=1");
    checkDemo($query->num_rows===351 && count(array_unique(array_column($query->rows,'product_id')))===351 && !in_array(null,array_column($query->rows,'pool_id'),true),'351 products have one active pool each');
    foreach ($query->rows as $row) {
        $tiers=$db->query('SELECT * FROM oc_poolbuy_pool_tier WHERE pool_id='.(int)$row['pool_id'].' ORDER BY min_qty')->rows;
        $result=Opencart\System\Library\Extension\Poolbuy\PricingService::validateTiers($tiers,(float)$row['price'],(int)$row['minimum']);
        if (!$result['valid']) throw new RuntimeException('Invalid tiers for '.$row['product_id']);
    }
    echo "PASS all tier ladders\n";
    $fields = $db->query("SELECT custom_field_id FROM oc_custom_field WHERE custom_field_id BETWEEN 29 AND 32 AND status=1");
    checkDemo($fields->num_rows === 4, 'B2B registration fields initialized');
    $types = $db->query("SELECT custom_field_value_id FROM oc_custom_field_value WHERE custom_field_id=30");
    checkDemo($types->num_rows === 6, 'Business type choices initialized');
    $prior=$db->query("SELECT * FROM oc_poolbuy_pool WHERE product_id=42 AND status='active'")->row;
    $db->query("UPDATE oc_poolbuy_pool SET status='fulfilled' WHERE product_id=42");
    $ensure=fn()=>Opencart\System\Library\Extension\Poolbuy\DefaultPool::ensure($db,42,1);
    $id=$ensure();
    $new=$db->query("SELECT * FROM oc_poolbuy_pool WHERE pool_id=$id")->row;
    checkDemo($id>0 && $id===$ensure() && (int)$new['reserved_qty']===0,'empty replacement pool is idempotent');
    $prior['status']='fulfilled';
    checkDemo($db->query("SELECT * FROM oc_poolbuy_pool WHERE pool_id=".(int)$prior['pool_id'])->row===$prior,'fulfilled pool and reservations preserved');
} finally {
    $db->query('ROLLBACK');
}
