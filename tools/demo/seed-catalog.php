<?php
declare(strict_types=1);

use Opencart\System\Library\Extension\Poolbuy\PricingService;

// Run only from the disposable demo installer after OpenCart and the PoolBuy schema are installed.
if (PHP_SAPI !== 'cli' || !defined('POOLBUY_DEMO_SEED') || POOLBUY_DEMO_SEED !== true || !isset($db) || !($db instanceof mysqli)) {
    throw new RuntimeException('Use the local demo installer.');
}

(static function (mysqli $db): void {
    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
    $db->set_charset('utf8mb4');
    $scalar = static fn(string $sql) => $db->query($sql)->fetch_row()[0];
    if ($scalar('SELECT DATABASE()') !== 'poolbuy_demo') {
        throw new RuntimeException('Only the isolated poolbuy_demo database is supported.');
    }
    if ($scalar("SELECT COUNT(*) FROM oc_poolbuy_pool WHERE reference LIKE 'PB-DEMO-POOL-%'") > 0) {
        echo "Demo catalog already installed. No changes made.\n";
        return;
    }
    foreach (['customer', 'order', 'poolbuy_pool', 'poolbuy_seller', 'poolbuy_reservation'] as $table) {
        if ($scalar("SELECT COUNT(*) FROM oc_$table") > 0) {
            throw new RuntimeException("Expected an unused demo database. Found rows in oc_$table.");
        }
    }
    if ($scalar("SELECT COUNT(*) FROM oc_product WHERE product_id > 49 OR (image NOT LIKE 'catalog/demo/%' AND NOT (product_id=35 AND image='' AND model='Product 8'))") ||
        $scalar("SELECT COUNT(*) FROM oc_category WHERE category_id > 100")) {
        throw new RuntimeException('Refusing to overwrite a customized catalog.');
    }

    $upload = dirname(__DIR__, 2) . '/upload';
    require_once $upload . '/extension/poolbuy/system/library/pricing_service.php';
    $catalog = json_decode(file_get_contents(__DIR__ . '/seed-data/catalog.json'), true, 512, JSON_THROW_ON_ERROR);
    $fp = fopen(__DIR__ . '/seed-data/b2b_products_catalog.csv', 'r');
    $read = static fn() => fgetcsv($fp, 0, ',', '"', '');
    $read();
    $products = [];
    while (($row = $read()) !== false) {
        $products[(int)$row[0]] = $row;
    }
    fclose($fp);
    if (array_keys($products) !== array_keys($catalog['products']) || count($products) !== 351) {
        throw new RuntimeException('Inconsistent demo data files.');
    }

    require __DIR__ . "/photos.php";
    // Only reference local images present in this checkout. Never substitute another product.
    $photo = static fn(string $path) => $path && is_file($upload . '/image/' . $path) ? $path : '';
    $insert = static function (string $table, array $data) use ($db): int {
        $keys = implode('`,`', array_keys($data));
        $params = implode(',', array_fill(0, count($data), '?'));
        $db->execute_query("INSERT INTO `oc_$table` (`$keys`) VALUES ($params)", array_values($data));
        return (int)$db->insert_id;
    };
    $language = (int)$scalar("SELECT language_id FROM oc_language WHERE code = 'en-gb'");
    if (!$language) {
        throw new RuntimeException('Expected the OpenCart English language pack.');
    }
    $now = $scalar('SELECT NOW()');
    $dates = ['date_added' => $now, 'date_modified' => $now];
    $db->begin_transaction();
    try {
        // Remove only the stock OpenCart sample catalog from this new demo installation.
        foreach (['product_attribute', 'product_code', 'product_description', 'product_discount', 'product_image',
                  'product_option_value', 'product_option', 'product_reward', 'product_related', 'product_to_category',
                  'product_to_store', 'product', 'category_description', 'category_path', 'category_to_store',
                  'category', 'manufacturer_to_store', 'manufacturer', 'review'] as $table) {
            $db->query("DELETE FROM oc_$table");
        }
        $db->query("DELETE FROM oc_seo_url WHERE `key` IN ('product_id','category_id','manufacturer_id','path')");
        $taxClasses = [5=>11, 12=>12, 18=>13, 28=>14];
        foreach ($taxClasses as $rate => $class) {
            $insert('tax_class', ['tax_class_id'=>$class, 'title'=>"GST $rate%", 'description'=>"GST $rate%"]);
        }
        $seller = $insert('poolbuy_seller', ['name'=>'PoolBuy Demo Supplier', 'slug'=>'demo-supplier', 'status'=>1] + $dates);
        foreach ($catalog['categories'] as $id => $cat) {
            $parent = $cat['parent_id'];
            $insert('category', ['category_id'=>$id, 'image'=>$photo($cat['image']), 'parent_id'=>$parent,
                                'status'=>1, 'sort_order'=>$id]);
            $insert('category_description', ['category_id'=>$id, 'language_id'=>$language, 'name'=>$cat['name'],
                    'meta_title'=>$cat['name'], 'meta_description'=>'', 'meta_keyword'=>'', 'description'=>'']);
            $insert('category_to_store', ['category_id'=>$id, 'store_id'=>0]);
            foreach (($parent ? [$parent, $id] : [$id]) as $level => $path) {
                $insert('category_path', ['category_id'=>$id, 'path_id'=>$path, 'level'=>$level]);
            }
        }
        $manufacturers = [''=>0];
        foreach ($products as $id => $row) {
            [, $name, $model, $unit, $base, $tax, , $minimum, $target, $filled] = $row;
            $minimum = (int)$minimum;
            $item = $catalog['products'][$id];
            $brand = $item['manufacturer'];
            if (!isset($manufacturers[$brand])) {
                $manufacturers[$brand] = $insert('manufacturer', ['name'=>$brand, 'image'=>'']);
                $insert('manufacturer_to_store', ['manufacturer_id'=>$manufacturers[$brand], 'store_id'=>0]);
            }
            $insert('product', ['product_id'=>$id, 'model'=>$model, 'location'=>'', 'image'=>$photo($item['image']),
                    'quantity'=>max(1000, (int)$target), 'minimum'=>$minimum, 'stock_status_id'=>5, 'status'=>1,
                    'manufacturer_id'=>$manufacturers[$brand], 'date_available'=>substr($now, 0, 10), 'price'=>$base,
                    'tax_class_id'=>$taxClasses[(int)$tax], 'weight_class_id'=>1, 'length_class_id'=>1] + $dates);
            $insert('product_description', ['product_id'=>$id, 'language_id'=>$language, 'name'=>$name,
                    'description'=>"Minimum order of $minimum $unit. GST $tax applies to the unit price.",
                    'tag'=>'', 'meta_title'=>$name, 'meta_description'=>'', 'meta_keyword'=>'']);
            $insert('product_code', ['product_id'=>$id, 'code'=>'sku', 'value'=>$model]);
            $insert('product_to_store', ['product_id'=>$id, 'store_id'=>0]);
            foreach ($item['categories'] as $category) {
                $insert('product_to_category', ['product_id'=>$id, 'category_id'=>$category]);
            }
            foreach ($item['gallery'] as $i => $path) {
                if ($photo($path)) {
                    $insert('product_image', ['product_id'=>$id, 'image'=>$path, 'sort_order'=>$i+1]);
                }
            }

            // Keep the base MOQ at catalog price, then use lower prices at the CSV quantity breaks.
            $tiers = [['min_qty'=>$minimum, 'max_qty'=>null, 'price'=>(float)$base]];
            foreach (array_slice($row, 10) as $raw) {
                if ($raw === '') {
                    continue;
                }
                if (!preg_match('/^(\d+)(?:-|\+).*?@ ₹([.\d]+)/u', $raw, $matches)) {
                    throw new RuntimeException("Bad tier on product $id");
                }
                $qty = (int)$matches[1];
                $price = (float)$matches[2];
                $last = array_key_last($tiers);
                if ($qty > $tiers[$last]['min_qty'] && $price < $tiers[$last]['price']) {
                    $tiers[$last]['max_qty'] = $qty - 1;
                    $tiers[] = ['min_qty'=>$qty, 'max_qty'=>null, 'price'=>$price];
                }
            }
            $validation = PricingService::validateTiers($tiers, (float)$base, $minimum);
            if (!$validation['valid'] || count($tiers) < 2) {
                throw new RuntimeException("Invalid ladder on product $id " . implode(', ', $validation['errors']));
            }
            $insert('poolbuy_product_seller', ['product_id'=>$id, 'seller_id'=>$seller]);
            $pool = $insert('poolbuy_pool', ['product_id'=>$id, 'seller_id'=>$seller, 'title'=>$name,
                'reference'=>"PB-DEMO-POOL-$id", 'moq_target'=>$target, 'reserved_qty'=>$filled,
                'unit_label'=>$unit, 'currency_code'=>'INR', 'status'=>'active', 'date_start'=>$now,
                'date_end'=>$scalar('SELECT NOW() + INTERVAL ' . ($id === 34 ? '40 HOUR' : '30 DAY')),
                'min_qty_per_buyer'=>$minimum] + $dates);
            foreach ($tiers as $rank => $tier) {
                $insert('poolbuy_pool_tier', ['pool_id'=>$pool, 'sort_order'=>$rank] + $tier);
            }
            if ((int)$filled > 0) {
                // Synthetic, unowned demo volume. Never use a real customer account.
                $insert('poolbuy_reservation', ['pool_id'=>$pool, 'customer_id'=>0, 'quantity'=>$filled,
                    'unit_price_locked'=>PricingService::currentUnitPrice($tiers, (int)$filled, (float)$base),
                    'reference'=>"PB-DEMO-FILL-$id", 'status'=>'confirmed'] + $dates);
            }
        }
        // Local option fixtures. Shoe choices follow the supplied footwear seeding script.
        $shoeSizes = static fn(int $first, int $last) => array_map(
            static fn(int $uk) => 'UK ' . $uk . ' / EU ' . ($uk + 34), range($first, $last)
        );
        $assorted = ['Assorted Pre-pack (40-45)'];
        $options = [
            42=>['Size'=>['S','M','L','XL','2XL','3XL'], 'Color'=>['Jet Black','Optic White','Navy Blue','Grey','Red']],
            34=>['Thread Size'=>['M6','M8','M10'], 'Material Grade'=>['8.8 Zinc Plated','8.8 Black Oxide']],
            35=>['Pack Size'=>['50 Cartons','100 Cartons']],
            52=>['Chain Length'=>['18 inch','20 inch','22 inch']],
            54=>['Variety'=>['Amethyst','Rose Quartz','Assorted']],
            2008=>['Shoe Size'=>array_merge($shoeSizes(7, 11), $assorted), 'Color'=>['Jet Black','Tan Brown']],
            2009=>['Shoe Size'=>array_merge($shoeSizes(6, 10), $assorted), 'Color'=>['Jet Black','Navy Blue','Optic White']],
            2253=>['Shoe Size'=>$shoeSizes(6, 11), 'Color'=>['Jet Black','Wheat / Tan']]
        ];
        $groups = $values = [];
        foreach ($options as $id => $choices) {
            foreach ($choices as $label => $labels) {
                if (!isset($groups[$label])) {
                    $groups[$label] = $insert('option', ['type'=>'select', 'validation'=>'', 'sort_order'=>count($groups)]);
                    $insert('option_description', ['option_id'=>$groups[$label], 'language_id'=>$language, 'name'=>$label]);
                }
                $group = $groups[$label];
                $option = $insert('product_option', ['product_id'=>$id, 'option_id'=>$group, 'value'=>'', 'required'=>1]);
                foreach ($labels as $index => $value) {
                    if (!isset($values[$group][$value])) {
                        $values[$group][$value] = $insert('option_value', ['option_id'=>$group, 'image'=>'',
                            'sort_order'=>str_starts_with($value, 'UK ') ? (int)substr($value, 3) : ($value === $assorted[0] ? 12 : $index)]);
                        $insert('option_value_description', ['option_value_id'=>$values[$group][$value], 'option_id'=>$group,
                            'language_id'=>$language, 'name'=>$value]);
                    }
                    $insert('product_option_value', ['product_id'=>$id, 'product_option_id'=>$option, 'option_id'=>$group,
                        'option_value_id'=>$values[$group][$value], 'quantity'=>1000, 'subtract'=>1,
                        'price'=>['XL'=>10, '2XL'=>20, '3XL'=>30][$value] ?? 0, 'price_prefix'=>'+',
                        'points_prefix'=>'+', 'weight'=>0, 'weight_prefix'=>'+']);
                }
            }
        }
        $db->commit();
        echo "Seeded 351 products and pools from demo fixtures.\n";
    } catch (Throwable $error) {
        $db->rollback();
        throw $error;
    }
})($db);
