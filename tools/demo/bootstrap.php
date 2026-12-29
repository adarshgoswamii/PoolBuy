<?php
// Local demo only. Run once after the OpenCart CLI install, before starting the web server.
if (PHP_SAPI !== 'cli') exit(1);
date_default_timezone_set("UTC");
require __DIR__ . '/../../upload/config.php';
if (DB_DATABASE !== 'poolbuy_demo' || DB_PREFIX !== 'oc_' || !in_array(DB_HOSTNAME, ['127.0.0.1','demo-db'], true)) {
    throw new RuntimeException('Expected an isolated poolbuy_demo database.');
}
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
$db = new mysqli(DB_HOSTNAME, DB_USERNAME, DB_PASSWORD, DB_DATABASE, DB_PORT);
$db->set_charset('utf8mb4');
$db->query("SET time_zone = '+00:00'");
if ($db->query("SELECT 1 FROM oc_customer LIMIT 1")->num_rows || $db->query("SELECT 1 FROM oc_order LIMIT 1")->num_rows) {
    throw new RuntimeException('Refusing to seed a used store.');
}
require DIR_SYSTEM . 'engine/registry.php';
require DIR_SYSTEM . 'engine/model.php';
require DIR_SYSTEM . 'library/db.php';
require DIR_SYSTEM . 'library/db/mysqli.php';
require DIR_EXTENSION . 'poolbuy/admin/model/module/poolbuy.php';
$registry = new Opencart\System\Engine\Registry();
$registry->set('db', new Opencart\System\Library\DB('mysqli', DB_HOSTNAME, DB_USERNAME, DB_PASSWORD, DB_DATABASE, DB_PORT));
(new Opencart\Admin\Model\Extension\Poolbuy\Module\Poolbuy($registry))->install();
$db->query(file_get_contents(__DIR__.'/../poolbuy/register_extension.sql'));
$db->query("INSERT INTO oc_extension (extension,type,code) SELECT 'poolbuy','module','poolbuy' WHERE NOT EXISTS (SELECT 1 FROM oc_extension WHERE code='poolbuy')");
$db->query("UPDATE oc_currency SET status=0 WHERE code <> 'INR'");
$db->query("INSERT INTO oc_currency (title,code,symbol_left,symbol_right,decimal_place,value,status,date_modified)
 SELECT 'Indian Rupee','INR','₹','',2,1,1,NOW() WHERE NOT EXISTS (SELECT 1 FROM oc_currency WHERE code='INR')");
$db->query("UPDATE oc_currency SET status=1, value=1, symbol_left='₹', symbol_right='', decimal_place=2 WHERE code='INR'");
$db->query("UPDATE oc_setting SET value=REPLACE(value, 'Your Store', 'PoolBuy | Wholesale Marketplace') WHERE `key`='config_description'");
$settings = ['config_name'=>'PoolBuy', 'config_currency'=>'INR','config_currency_auto'=>0, 'config_country_id'=>99,
 'config_telephone'=>'', 'config_tax'=>0,'config_seo_url'=>0, 'module_poolbuy_status'=>1, 'module_poolbuy_currency_code'=>'INR',
 'module_poolbuy_currency_symbol'=>'₹','module_poolbuy_gateway'=>'mock','module_poolbuy_gst_rate'=>18,'module_poolbuy_pool_duration'=>7,
 'module_poolbuy_platform_fee'=>2,'module_poolbuy_retro_pricing'=>1,'module_poolbuy_cron_token'=>bin2hex(random_bytes(16))];
foreach ($settings as $key=>$value) {
    $code=str_starts_with($key,'config_')?'config':'module_poolbuy';
    $db->query("DELETE FROM oc_setting WHERE store_id=0 AND `key`='$key'");
    $db->query("INSERT INTO oc_setting (store_id,code,`key`,value,serialized) VALUES (0,'$code','$key','$value',0)");
}
foreach (['login'=>'beforeLogin','register'=>'beforeRegister','forgotten'=>'beforeForgotten'] as $route=>$method) {
    $db->query("DELETE FROM oc_event WHERE code='pb_demo_$route'");
    $db->query("INSERT INTO oc_event (code,description,`trigger`,action,status,sort_order) VALUES
    ('pb_demo_$route','PoolBuy sign-in pages','catalog/controller/account/$route/before','extension/poolbuy/event/auth.$method',1,1)");
}
// Native addCustomer only accepts groups enabled for storefront registration.
$db->query("INSERT INTO oc_customer_group (customer_group_id,approval,sort_order) VALUES (3,1,3)
    ON DUPLICATE KEY UPDATE approval=1");
$db->query("INSERT IGNORE INTO oc_customer_group_description (customer_group_id,language_id,name,description)
    SELECT 3,language_id,'Manufacturer','Seller applicant' FROM oc_language");
$db->query("DELETE FROM oc_setting WHERE store_id=0 AND `key`='config_customer_group_display'");
$db->query("INSERT INTO oc_setting (store_id,code,`key`,value,serialized) VALUES
    (0,'config','config_customer_group_display','[1,3]',1)");
// The restored registration wizard expects these fields in a fresh demo.
$fields = [29 => ['Company', 'text'], 30 => ['Business type', 'select'], 31 => ['GSTIN', 'text'], 32 => ['PAN', 'text']];
foreach ($fields as $id => [$name, $type]) {
    $db->execute_query("INSERT INTO oc_custom_field (custom_field_id,type,value,validation,location,status,sort_order) VALUES (?,?,'','','account',1,?)", [$id,$type,$id]);
    $db->execute_query("INSERT INTO oc_custom_field_description (custom_field_id,language_id,name) SELECT ?,language_id,? FROM oc_language WHERE code='en-gb'", [$id,$name]);
    foreach ([1,3] as $group) {
        $required = (int)($id === 29 || $id === 30 || ($id === 31 && $group === 3));
        $db->execute_query("INSERT INTO oc_custom_field_customer_group (custom_field_id,customer_group_id,required) VALUES (?,?,?)", [$id,$group,$required]);
    }
}
foreach (['Manufacturer','Trader','Wholesaler','Retailer','Service provider','Other'] as $index => $label) {
    $db->execute_query("INSERT INTO oc_custom_field_value (custom_field_id,sort_order) VALUES (30,?)", [$index]);
    $valueId = $db->insert_id;
    $db->execute_query("INSERT INTO oc_custom_field_value_description (custom_field_value_id,language_id,custom_field_id,name) SELECT ?,language_id,30,? FROM oc_language WHERE code='en-gb'", [$valueId,$label]);
}

define('POOLBUY_DEMO_SEED', true);
date_default_timezone_set("UTC");
require __DIR__.'/seed-catalog.php';

foreach (['addProduct', 'editProduct'] as $action) {
    $db->query("DELETE FROM oc_event WHERE code='pb_demo_$action'");
    $db->query("INSERT INTO oc_event (code,description,`trigger`,action,status,sort_order) VALUES
    ('pb_demo_$action','Ensure a current buying pool','admin/model/catalog/product.$action/after','extension/poolbuy/event/product.autoCreatePool',1,1)");
}

$db->query("CREATE TABLE IF NOT EXISTS oc_pb_interest (
    member CHAR(64) NOT NULL,
    zone VARCHAR(12) NOT NULL,
    item VARCHAR(36) NOT NULL,
    period VARCHAR(12) NOT NULL,
    expires DATETIME NOT NULL,
    PRIMARY KEY(member,zone,item,period),
    INDEX demand(zone,item,period,expires), INDEX expiry(expires)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
