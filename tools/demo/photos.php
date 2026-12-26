<?php
// Share the vetted preview assets. A product without a matching image keeps its placeholder.
if (PHP_SAPI !== 'cli' || !defined('POOLBUY_DEMO_SEED')) exit(1);
foreach ($catalog['products'] as $id => $item) {
    $path = "catalog/illustrations/$id.jpg";
    if (!is_file("$upload/image/$path")) continue;
    $catalog['products'][$id]['image'] = $path;
}
