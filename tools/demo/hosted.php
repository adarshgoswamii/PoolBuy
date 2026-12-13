<?php
// The only FastCGI entry point. Never forward an arbitrary path to PHP.
function unavailable(): never {
    http_response_code(404);
    exit('Unavailable in the sample store.');
}

$path = rawurldecode(explode('?', $_SERVER['REQUEST_URI'], 2)[0]);
$method = $_SERVER['REQUEST_METHOD'];
$root = realpath(__DIR__ . '/../../upload');

if (!in_array($path, ['/', '/index.php'], true)) {
    $types = [
        'css'=>'text/css', 'js'=>'text/javascript', 'png'=>'image/png', 'jpg'=>'image/jpeg',
        'jpeg'=>'image/jpeg', 'gif'=>'image/gif', 'webp'=>'image/webp', 'svg'=>'image/svg+xml',
        'ico'=>'image/x-icon', 'woff'=>'font/woff', 'woff2'=>'font/woff2', 'ttf'=>'font/ttf',
    ];
    $type = $types[strtolower(pathinfo($path, PATHINFO_EXTENSION))] ?? null;
    if ($method !== 'GET' || !$type || str_contains($path, '..') ||
        !preg_match('~^/(image/|catalog/view/|extension/[a-z0-9_]+/catalog/view/)[^\x00]+$~D', $path)) {
        unavailable();
    }
    $file = realpath($root . $path);
    if (!$file || $file !== $root . $path || !is_file($file)) unavailable();
    header('Content-Type: ' . $type);
    readfile($file);
    exit;
}

$route = $_GET['route'] ?? 'common/home';
$pages = [
    'common/home', 'product/category', 'product/product', 'product/search',
    'extension/poolbuy/pool', 'account/login', 'account/account', 'account/logout',
];
if ($method === 'POST' && $route === 'account/login.login') {
    if (($_POST['email'] ?? '') !== 'buyer@example.invalid' ||
        ($_POST['password'] ?? '') !== 'DemoBuyer!42' || !is_string($_GET['login_token'] ?? null)) {
        unavailable();
    }
    $_POST = array_intersect_key($_POST, array_flip(['email', 'password']));
} elseif ($method !== 'GET' || !in_array($route, $pages, true)) {
    unavailable();
}

// Prevent alternate routing, redirects, and changes to the shared buyer.
$_GET = array_intersect_key($_GET, array_flip([
    'route', 'language', 'customer_token', 'login_token', 'path', 'product_id',
    'pool_id', 'search', 'page', 'sort', 'order', 'limit', 'category_id', 'filter',
]));
$_GET['route'] = $route;
$_GET['language'] = 'en-gb';
$_SERVER['SCRIPT_NAME'] = '/index.php';
$_SERVER['SCRIPT_FILENAME'] = $root . '/index.php';
$_SERVER['HTTPS'] = 'on';
header('Cache-Control: private, no-store');
chdir($root);
require $root . '/index.php';
