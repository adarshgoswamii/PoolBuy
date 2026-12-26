<?php
// Expose the storefront front controller and public assets only.
$path = rawurldecode(explode('?', $_SERVER['REQUEST_URI'], 2)[0]);
if ($path === '/' || $path === '/index.php') {
    chdir(__DIR__.'/../../upload');
    $_SERVER['SCRIPT_NAME']='/index.php';
    require 'index.php';
    return true;
}
if (!str_contains($path, '..') && !str_contains($path, '\\') &&
    preg_match('~^/(?:image/|catalog/view/|extension/[^/]+/catalog/view/).+\.(?:webp|jpg|jpeg|png|gif|svg|ico|css|js|woff2?|ttf|json|map)$~iD', $path)) {
    return false;
}
http_response_code(404);
echo 'Not found';
