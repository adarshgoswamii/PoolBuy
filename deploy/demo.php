<?php
declare(strict_types=1);
if (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) === '/healthz') {
    require '/preview/upload/config.php';
    try {
        $db = new mysqli(DB_HOSTNAME, DB_USERNAME, DB_PASSWORD, DB_DATABASE, (int) DB_PORT);
        if (!$db->query('SELECT product_id FROM oc_product LIMIT 1')->num_rows) throw new RuntimeException();
        $api = @fsockopen('127.0.0.1', 8091, $errno, $message, 1);
        if (!$api) throw new RuntimeException();
        fclose($api);
        echo 'ready';
    } catch (Throwable $error) {
        error_log("PoolBuy health check " . get_class($error) . " " . $error->getCode());
        http_response_code(503);
    }
    exit;
}
define('POOLBUY_SELLER_DEMO', true);
chdir('/preview/upload');
$_SERVER['SCRIPT_NAME'] = '/index.php';
$_SERVER['PHP_SELF'] = '/index.php';
if (getenv('POOLBUY_DEMO_HOST')) {
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['SERVER_PORT'] = '443';
    $_SERVER['HTTP_HOST'] = getenv('POOLBUY_DEMO_HOST');
}
header('Cache-Control: private, no-store');
