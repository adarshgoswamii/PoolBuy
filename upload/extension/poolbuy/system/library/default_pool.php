<?php
namespace Opencart\System\Library\Extension\Poolbuy;

require_once __DIR__ . '/pricing_service.php';

/** Shared by catalog recovery and the admin product events. */
final class DefaultPool {
    public static function ensure(object $db, int $id, int $language): int {
        if ($id < 1) return 0;
        $prefix = DB_PREFIX;
        $name = 'pb_' . md5(DB_DATABASE . $prefix . $id);
        if (!(int)$db->query("SELECT GET_LOCK('$name', 5) AS acquired")->row['acquired']) {
            throw new \RuntimeException('Could not acquire the product pool lock.');
        }
        try {
            $existing = $db->query("SELECT pool_id FROM {$prefix}poolbuy_pool WHERE product_id=$id AND status='active'
                AND date_start<=NOW() AND date_end>NOW() ORDER BY pool_id DESC LIMIT 1")->row;
            if ($existing) return (int)$existing['pool_id'];
            $product = $db->query("SELECT p.price,p.minimum,d.name,s.seller_id FROM {$prefix}product p
                JOIN {$prefix}product_description d ON d.product_id=p.product_id AND d.language_id=$language
                LEFT JOIN {$prefix}poolbuy_product_seller s ON s.product_id=p.product_id
                WHERE p.product_id=$id AND p.status=1")->row;
            if (!$product || $product['price'] <= 0) return 0;
            $qty = max(1,(int)$product['minimum']);
            $base = round((float)$product['price'], 2);
            $tiers = [];
            foreach (($base >= 20000 ? [1=>100,2=>96,5=>92,10=>88] : [1=>100,2=>95,5=>90,10=>85]) as $factor=>$pct) {
                $price = round($base * $pct / 100, 2);
                if ($price <= 0 || ($tiers && $price >= end($tiers)['price'])) continue;
                $min = $qty * $factor;
                if ($tiers) $tiers[array_key_last($tiers)]['max_qty'] = $min-1;
                $tiers[] = ['min_qty'=>$min, 'max_qty'=>null, 'price'=>$price];
            }
            if (!PricingService::validateTiers($tiers, $base, $qty)['valid']) return 0;

            // Keep completed pools, their reservations, and independent retail discounts intact.
            $ref = "PB-DEMO-POOL-$id";
            if ($db->query("SELECT pool_id FROM {$prefix}poolbuy_pool WHERE reference='$ref'")->num_rows) {
                $ref = "PB-$id-" . bin2hex(random_bytes(8));
            }
            $title = $db->escape((string)$product['name']);
            $seller = (int)($product['seller_id'] ?? 0);
            $target = 10 * $qty;
            $outer = (int)$db->query('SELECT @@in_transaction AS txn')->row['txn'];
            $db->query($outer ? 'SAVEPOINT poolbuy_default' : 'START TRANSACTION');
            try {
                $db->query("INSERT INTO {$prefix}poolbuy_pool
                    (product_id,seller_id,title,reference,moq_target,reserved_qty,unit_label,currency_code,status,
                    date_start,date_end,min_qty_per_buyer,date_added,date_modified)
                    VALUES ($id,$seller,'$title','$ref',$target,0,'Units','INR','active',NOW(),DATE_ADD(NOW(),INTERVAL 30 DAY),$qty,NOW(),NOW())");
                $pool = (int)$db->getLastId();
                foreach ($tiers as $rank=>$tier) {
                    $min = $tier['min_qty'];
                    $max = $tier['max_qty'] ?? 'NULL';
                    $price = $tier['price'];
                    $db->query("INSERT INTO {$prefix}poolbuy_pool_tier (pool_id,min_qty,max_qty,price,sort_order)
                        VALUES ($pool,$min,$max,$price,$rank)");
                }
                $db->query($outer ? 'RELEASE SAVEPOINT poolbuy_default' : 'COMMIT');
                return $pool;
            } catch (\Throwable $e) {
                $db->query($outer ? 'ROLLBACK TO SAVEPOINT poolbuy_default' : 'ROLLBACK');
                throw $e;
            }
        } finally {
            $db->query("SELECT RELEASE_LOCK('$name')");
        }
    }
}
