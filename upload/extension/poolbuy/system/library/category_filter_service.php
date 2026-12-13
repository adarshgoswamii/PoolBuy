<?php
namespace Opencart\System\Library\Extension\Poolbuy;

/**
 * Class CategoryFilterService
 *
 * Single Source of Truth for PoolBuy Category Listing Filters, Disjunctive Faceting,
 * Pool-Aware Sorting, and Category Statistics.
 *
 * Strict read-only operations. Zero database mutations.
 *
 * @package Opencart\System\Library\Extension\Poolbuy
 */
class CategoryFilterService {
    /**
     * Format money in Indian numbering format (e.g. 1,25,000)
     */
    public static function formatIndianMoney(float $amount, string $symbol = '₹'): string {
        $amount = round($amount, 2);
        $parts = explode('.', sprintf('%.2f', $amount));
        $intPart = $parts[0];
        $decPart = $parts[1] ?? '00';

        $isNegative = false;
        if (str_starts_with($intPart, '-')) {
            $isNegative = true;
            $intPart = substr($intPart, 1);
        }

        $len = strlen($intPart);
        if ($len > 3) {
            $last3 = substr($intPart, -3);
            $rest = substr($intPart, 0, $len - 3);
            $restFormatted = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest);
            $formattedInt = $restFormatted . ',' . $last3;
        } else {
            $formattedInt = $intPart;
        }

        $formatted = ($isNegative ? '-' : '') . $symbol . $formattedInt;
        if ((float)$decPart > 0) {
            $formatted .= '.' . $decPart;
        }
        return $formatted;
    }

    /**
     * Fetch all candidate products for a category with pool details, tiers, and attributes.
     * Uses a single batch lookup to eliminate N+1 queries.
     *
     * @param object $db OpenCart DB
     * @param int    $categoryId
     * @param int    $storeId
     * @param int    $languageId
     * @return array<int, array<string, mixed>> Indexed by product_id
     */
    public static function getCategoryCandidateProducts(object $db, int $categoryId, int $storeId = 0, int $languageId = 1): array {
        $sql = "
            SELECT 
                p.product_id,
                p.model,
                p.price AS direct_price,
                p.tax_class_id,
                p.sort_order,
                p.date_added,
                p.image,
                pd.name,
                pd.description,
                pl.pool_id,
                pl.reference AS pool_reference,
                pl.status AS pool_status,
                pl.moq_target,
                pl.reserved_qty,
                pl.unit_label,
                pl.date_end,
                pl.lead_time,
                s.seller_id,
                s.name AS seller_name,
                s.verified_seller,
                s.gst_verified,
                s.location AS seller_location
            FROM `" . DB_PREFIX . "product_to_category` p2c
            INNER JOIN `" . DB_PREFIX . "product` p ON (p2c.product_id = p.product_id AND p.status = '1' AND p.date_available <= NOW())
            INNER JOIN `" . DB_PREFIX . "product_to_store` p2s ON (p.product_id = p2s.product_id AND p2s.store_id = '" . (int)$storeId . "')
            LEFT JOIN `" . DB_PREFIX . "product_description` pd ON (p.product_id = pd.product_id AND pd.language_id = '" . (int)$languageId . "')
            LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` pl ON (p.product_id = pl.product_id AND pl.status IN ('active', 'reached', 'closed', 'fulfilled', 'expired'))
            LEFT JOIN `" . DB_PREFIX . "poolbuy_seller` s ON (pl.seller_id = s.seller_id)
            WHERE p2c.category_id = '" . (int)$categoryId . "'
            GROUP BY p.product_id
            ORDER BY p.sort_order ASC, p.product_id ASC
        ";

        $query = $db->query($sql);
        if (empty($query->rows)) {
            // Check if subcategory products should be included if direct products are 0
            $subSql = "
                SELECT 
                    p.product_id,
                    p.model,
                    p.price AS direct_price,
                    p.tax_class_id,
                    p.sort_order,
                    p.date_added,
                    p.image,
                    pd.name,
                    pd.description,
                    pl.pool_id,
                    pl.reference AS pool_reference,
                    pl.status AS pool_status,
                    pl.moq_target,
                    pl.reserved_qty,
                    pl.unit_label,
                    pl.date_end,
                    pl.lead_time,
                    s.seller_id,
                    s.name AS seller_name,
                    s.verified_seller,
                    s.gst_verified,
                    s.location AS seller_location
                FROM `" . DB_PREFIX . "category_path` cp
                INNER JOIN `" . DB_PREFIX . "product_to_category` p2c ON (cp.category_id = p2c.category_id)
                INNER JOIN `" . DB_PREFIX . "product` p ON (p2c.product_id = p.product_id AND p.status = '1' AND p.date_available <= NOW())
                INNER JOIN `" . DB_PREFIX . "product_to_store` p2s ON (p.product_id = p2s.product_id AND p2s.store_id = '" . (int)$storeId . "')
                LEFT JOIN `" . DB_PREFIX . "product_description` pd ON (p.product_id = pd.product_id AND pd.language_id = '" . (int)$languageId . "')
                LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` pl ON (p.product_id = pl.product_id AND pl.status IN ('active', 'reached', 'closed', 'fulfilled', 'expired'))
                LEFT JOIN `" . DB_PREFIX . "poolbuy_seller` s ON (pl.seller_id = s.seller_id)
                WHERE cp.path_id = '" . (int)$categoryId . "'
                GROUP BY p.product_id
                ORDER BY p.sort_order ASC, p.product_id ASC
            ";
            $query = $db->query($subSql);
        }

        $products = [];
        $poolIds = [];
        $productIds = [];

        foreach ($query->rows as $row) {
            $pid = (int)$row['product_id'];
            $products[$pid] = $row;
            $productIds[] = $pid;
            if (!empty($row['pool_id'])) {
                $poolIds[] = (int)$row['pool_id'];
            }
        }

        if (empty($products)) {
            return [];
        }

        // Batch load tiers for all pools
        $tiersByPool = [];
        if (!empty($poolIds)) {
            $tQuery = $db->query("
                SELECT pool_id, min_qty, max_qty, price 
                FROM `" . DB_PREFIX . "poolbuy_pool_tier` 
                WHERE pool_id IN (" . implode(',', $poolIds) . ") 
                ORDER BY pool_id ASC, min_qty ASC
            ");
            foreach ($tQuery->rows as $t) {
                $tiersByPool[(int)$t['pool_id']][] = [
                    'min_qty' => (int)$t['min_qty'],
                    'max_qty' => $t['max_qty'] !== null ? (int)$t['max_qty'] : null,
                    'price'   => (float)$t['price']
                ];
            }
        }

        // Batch load product attributes
        $attrsByProduct = [];
        if (!empty($productIds)) {
            $aQuery = $db->query("
                SELECT pa.product_id, pa.attribute_id, a.attribute_group_id, ad.name AS attribute_name, pa.text 
                FROM `" . DB_PREFIX . "product_attribute` pa
                INNER JOIN `" . DB_PREFIX . "attribute` a ON (pa.attribute_id = a.attribute_id)
                INNER JOIN `" . DB_PREFIX . "attribute_description` ad ON (a.attribute_id = ad.attribute_id AND ad.language_id = '" . (int)$languageId . "')
                WHERE pa.product_id IN (" . implode(',', $productIds) . ") AND TRIM(pa.text) != ''
            ");
            foreach ($aQuery->rows as $a) {
                $attrsByProduct[(int)$a['product_id']][(int)$a['attribute_id']][] = trim($a['text']);
            }
        }

        // Compute normalized figures for each product
        $now = time();
        foreach ($products as $pid => &$prod) {
            $poolId = (int)($prod['pool_id'] ?? 0);
            $tiers = $tiersByPool[$poolId] ?? [];
            $directPrice = (float)($prod['direct_price'] ?? 0);
            $moq = max(1, (int)($prod['moq_target'] ?? 1));
            $reserved = (int)($prod['reserved_qty'] ?? 0);

            // Unit Price via PricingService logic
            $ladder = !empty($tiers) ? PricingService::normaliseTiers($tiers, $directPrice, $moq) : [];
            $entryPrice = !empty($ladder) ? (float)$ladder[0]['price'] : $directPrice;
            $bestPrice = !empty($ladder) ? (float)$ladder[count($ladder) - 1]['price'] : $entryPrice;
            $currentPoolPrice = PricingService::currentUnitPrice($ladder, $reserved, $entryPrice);

            // Volume savings % vs direct buy price
            $savingsPct = 0;
            if ($directPrice > 0 && $bestPrice < $directPrice) {
                $savingsPct = (int)round((($directPrice - $bestPrice) / $directPrice) * 100);
            }

            // Fill percentage & time left
            $fillPct = (int)round(($reserved / $moq) * 100);
            $endTs = strtotime((string)($prod['date_end'] ?? '')) ?: 0;
            $secondsLeft = max(0, $endTs - $now);

            // Parse state code from location (e.g. "Bangalore, KA" -> "KA")
            $loc = trim((string)($prod['seller_location'] ?? ''));
            $stateCode = '';
            if (preg_match('/,\s*([A-Za-z]{2})$/', $loc, $m)) {
                $stateCode = strtoupper($m[1]);
            } elseif ($loc !== '') {
                $stateCode = $loc;
            }

            // Lead time in days
            $leadDays = 15;
            $leadStr = (string)($prod['lead_time'] ?? '');
            if (preg_match('/(\d+)\s*(?:-|to)\s*(\d+)/i', $leadStr, $lm)) {
                $leadDays = (int)$lm[2];
            } elseif (preg_match('/(\d+)/', $leadStr, $lm)) {
                $leadDays = (int)$lm[1];
            }

            $prod['pool_tiers'] = $ladder;
            $prod['entry_price'] = $entryPrice;
            $prod['best_price'] = $bestPrice;
            $prod['current_pool_price'] = $currentPoolPrice;
            $prod['savings_pct'] = $savingsPct;
            $prod['fill_pct'] = $fillPct;
            $prod['end_timestamp'] = $endTs;
            $prod['seconds_left'] = $secondsLeft;
            $prod['state_code'] = $stateCode;
            $prod['lead_days'] = $leadDays;
            $prod['attributes'] = $attrsByProduct[$pid] ?? [];
            $prod['gst_rate'] = PricingService::getGstRateByTaxClass((int)$prod['tax_class_id']);
        }
        unset($prod);

        return $products;
    }

    /**
     * Compute Disjunctive Faceting and Filter Results
     *
     * @param array<int, array<string, mixed>> $candidates All candidate products
     * @param array<string, mixed>             $params     Validated filter parameters
     * @param object                           $db
     * @param int                              $languageId
     * @return array<string, mixed>
     */
    public static function processCategoryFilters(array $candidates, array $params, object $db, int $languageId = 1): array {
        if (empty($candidates)) {
            return [
                'total'           => 0,
                'product_ids'     => [],
                'facets'          => [],
                'active_filters'  => [],
                'stats'           => ['open_pools' => 0, 'suppliers' => 0, 'min_price' => 0, 'min_price_formatted' => ''],
                'price_bounds'    => ['min' => 0, 'max' => 0]
            ];
        }

        // Calculate Category Overall Price Bounds
        $allPrices = array_column($candidates, 'current_pool_price');
        $catMinPrice = !empty($allPrices) ? floor(min($allPrices)) : 0;
        $catMaxPrice = !empty($allPrices) ? ceil(max($allPrices)) : 1000;

        // Extract requested filters
        $reqStatus   = !empty($params['pb_status']) ? (string)$params['pb_status'] : '';
        $reqPriceMin = isset($params['pb_price_min']) && is_numeric($params['pb_price_min']) ? (float)$params['pb_price_min'] : null;
        $reqPriceMax = isset($params['pb_price_max']) && is_numeric($params['pb_price_max']) ? (float)$params['pb_price_max'] : null;
        $reqMoq      = isset($params['pb_moq']) && is_numeric($params['pb_moq']) ? (int)$params['pb_moq'] : null;
        $reqSave     = isset($params['pb_save']) && is_numeric($params['pb_save']) ? (int)$params['pb_save'] : null;
        $reqStates   = !empty($params['pb_state']) ? array_filter(array_map('trim', explode(',', (string)$params['pb_state']))) : [];
        $reqGst      = !empty($params['pb_gst']) ? array_filter(array_map('intval', explode(',', (string)$params['pb_gst']))) : [];
        $reqLead     = !empty($params['pb_lead']) ? (string)$params['pb_lead'] : '';
        $reqAttrs    = !empty($params['pb_attr']) && is_array($params['pb_attr']) ? $params['pb_attr'] : [];

        // Define predicate checks for each product
        $checkers = [
            'status' => function($p) use ($reqStatus) {
                if ($reqStatus === '') return true;
                if ($reqStatus === 'open') return ($p['pool_status'] ?? '') === 'active';
                if ($reqStatus === 'almost_full') return ($p['fill_pct'] ?? 0) >= 75;
                if ($reqStatus === 'closing_7d') return ($p['seconds_left'] ?? 0) > 0 && ($p['seconds_left'] ?? 0) <= 86400 * 7;
                if ($reqStatus === 'closing_3d') return ($p['seconds_left'] ?? 0) > 0 && ($p['seconds_left'] ?? 0) <= 86400 * 3;
                if ($reqStatus === 'closing_24h') return ($p['seconds_left'] ?? 0) > 0 && ($p['seconds_left'] ?? 0) <= 86400;
                return true;
            },
            'price' => function($p) use ($reqPriceMin, $reqPriceMax) {
                $price = (float)($p['current_pool_price'] ?? 0);
                if ($reqPriceMin !== null && $price < $reqPriceMin) return false;
                if ($reqPriceMax !== null && $price > $reqPriceMax) return false;
                return true;
            },
            'moq' => function($p) use ($reqMoq) {
                if ($reqMoq === null || $reqMoq <= 0) return true;
                return (int)($p['moq_target'] ?? 1) <= $reqMoq;
            },
            'savings' => function($p) use ($reqSave) {
                if ($reqSave === null || $reqSave <= 0) return true;
                return (int)($p['savings_pct'] ?? 0) >= $reqSave;
            },
            'state' => function($p) use ($reqStates) {
                if (empty($reqStates)) return true;
                return in_array($p['state_code'] ?? '', $reqStates, true);
            },
            'gst' => function($p) use ($reqGst) {
                if (empty($reqGst)) return true;
                $rate = (int)round($p['gst_rate'] ?? 18);
                return in_array($rate, $reqGst, true);
            },
            'lead' => function($p) use ($reqLead) {
                if ($reqLead === '') return true;
                $days = (int)($p['lead_days'] ?? 15);
                if ($reqLead === '10d') return $days <= 10;
                if ($reqLead === '15d') return $days <= 15;
                if ($reqLead === '15d_plus') return $days > 15;
                return true;
            },
            'attrs' => function($p) use ($reqAttrs) {
                if (empty($reqAttrs)) return true;
                foreach ($reqAttrs as $attrId => $selectedValues) {
                    if (empty($selectedValues) || !is_array($selectedValues)) continue;
                    $prodAttrValues = $p['attributes'][$attrId] ?? [];
                    // Check if product has at least one of the selected values (OR within attribute)
                    $matched = false;
                    foreach ($selectedValues as $val) {
                        if (in_array($val, $prodAttrValues, true)) {
                            $matched = true;
                            break;
                        }
                    }
                    if (!$matched) return false;
                }
                return true;
            }
        ];

        // Disjunctive Faceting Helper: matches all filters EXCEPT $excludeGroup
        $matchesExcept = function($product, string $excludeGroup) use ($checkers) {
            foreach ($checkers as $group => $predicate) {
                if ($group === $excludeGroup) continue;
                if (!$predicate($product)) return false;
            }
            return true;
        };

        // Complete match: passes ALL filters
        $matchingProductIds = [];
        foreach ($candidates as $pid => $prod) {
            $pass = true;
            foreach ($checkers as $predicate) {
                if (!$predicate($prod)) {
                    $pass = false;
                    break;
                }
            }
            if ($pass) {
                $matchingProductIds[] = $pid;
            }
        }

        // ==========================================
        // 1. POOL STATUS FACET (Disjunctive)
        // ==========================================
        $statusCounts = ['open' => 0, 'almost_full' => 0, 'closing_7d' => 0];
        foreach ($candidates as $prod) {
            if ($matchesExcept($prod, 'status')) {
                if (($prod['pool_status'] ?? '') === 'active') $statusCounts['open']++;
                if (($prod['fill_pct'] ?? 0) >= 75) $statusCounts['almost_full']++;
                if (($prod['seconds_left'] ?? 0) > 0 && ($prod['seconds_left'] ?? 0) <= 86400 * 7) $statusCounts['closing_7d']++;
            }
        }

        $statusOptions = [
            [
                'key'      => 'open',
                'label'    => 'Open Pools',
                'count'    => $statusCounts['open'],
                'selected' => $reqStatus === 'open',
                'disabled' => $statusCounts['open'] === 0
            ],
            [
                'key'      => 'almost_full',
                'label'    => 'Almost Full (75%+)',
                'count'    => $statusCounts['almost_full'],
                'selected' => $reqStatus === 'almost_full',
                'disabled' => $statusCounts['almost_full'] === 0
            ],
            [
                'key'      => 'closing_7d',
                'label'    => 'Closing Within 7 Days',
                'count'    => $statusCounts['closing_7d'],
                'selected' => $reqStatus === 'closing_7d',
                'disabled' => $statusCounts['closing_7d'] === 0
            ]
        ];

        // ==========================================
        // 2. MOQ PRESETS FACET (Disjunctive)
        // ==========================================
        $moqPresets = [25, 50, 100, 250, 500, 1000];
        $moqOptions = [];
        foreach ($moqPresets as $mVal) {
            $c = 0;
            foreach ($candidates as $prod) {
                if ($matchesExcept($prod, 'moq')) {
                    if ((int)($prod['moq_target'] ?? 1) <= $mVal) $c++;
                }
            }
            $moqOptions[] = [
                'val'      => $mVal,
                'label'    => '≤ ' . number_format($mVal) . ' units',
                'count'    => $c,
                'selected' => $reqMoq === $mVal,
                'disabled' => $c === 0
            ];
        }

        // ==========================================
        // 3. SAVINGS PRESETS FACET (Disjunctive)
        // ==========================================
        $savePresets = [10, 15, 20];
        $savingsOptions = [];
        foreach ($savePresets as $sVal) {
            $c = 0;
            foreach ($candidates as $prod) {
                if ($matchesExcept($prod, 'savings')) {
                    if ((int)($prod['savings_pct'] ?? 0) >= $sVal) $c++;
                }
            }
            $savingsOptions[] = [
                'val'      => $sVal,
                'label'    => $sVal . '% or more',
                'count'    => $c,
                'selected' => $reqSave === $sVal,
                'disabled' => $c === 0
            ];
        }

        // ==========================================
        // 4. SUPPLIER "SHIPS FROM" STATE (Disjunctive)
        // ==========================================
        $stateNames = [
            'KA' => 'Karnataka (Bangalore)',
            'GJ' => 'Gujarat (Surat)',
            'TN' => 'Tamil Nadu (Chennai)',
            'HR' => 'Haryana (Gurugram)',
            'NJ' => 'US East Hub'
        ];
        $stateOptions = [];
        $uniqueStates = array_unique(array_filter(array_column($candidates, 'state_code')));
        foreach ($uniqueStates as $st) {
            $c = 0;
            foreach ($candidates as $prod) {
                if ($matchesExcept($prod, 'state')) {
                    if (($prod['state_code'] ?? '') === $st) $c++;
                }
            }
            $stateOptions[] = [
                'code'     => $st,
                'name'     => $stateNames[$st] ?? $st,
                'count'    => $c,
                'selected' => in_array($st, $reqStates, true),
                'disabled' => $c === 0
            ];
        }
        usort($stateOptions, fn($a, $b) => $b['count'] <=> $a['count']);

        // ==========================================
        // 5. GST SLAB RATE (Disjunctive)
        // ==========================================
        $gstRates = [5, 12, 18, 28];
        $gstOptions = [];
        foreach ($gstRates as $rate) {
            $c = 0;
            foreach ($candidates as $prod) {
                if ($matchesExcept($prod, 'gst')) {
                    if ((int)round($prod['gst_rate'] ?? 18) === $rate) $c++;
                }
            }
            $gstOptions[] = [
                'rate'     => $rate,
                'label'    => $rate . '% GST',
                'count'    => $c,
                'selected' => in_array($rate, $reqGst, true),
                'disabled' => $c === 0
            ];
        }

        // ==========================================
        // 6. DISPATCH / LEAD TIME (Disjunctive)
        // ==========================================
        $leadCounts = ['10d' => 0, '15d' => 0];
        foreach ($candidates as $prod) {
            if ($matchesExcept($prod, 'lead')) {
                $days = (int)($prod['lead_days'] ?? 15);
                if ($days <= 10) $leadCounts['10d']++;
                if ($days <= 15) $leadCounts['15d']++;
            }
        }
        $leadOptions = [
            [
                'key'      => '10d',
                'label'    => 'Within 10 Days',
                'count'    => $leadCounts['10d'],
                'selected' => $reqLead === '10d',
                'disabled' => $leadCounts['10d'] === 0
            ],
            [
                'key'      => '15d',
                'label'    => 'Within 15 Days',
                'count'    => $leadCounts['15d'],
                'selected' => $reqLead === '15d',
                'disabled' => $leadCounts['15d'] === 0
            ]
        ];

        // ==========================================
        // 7. CATEGORY ATTRIBUTES (Disjunctive per attribute)
        // ==========================================
        // Find top attributes for these candidates that have between 2 and 12 distinct values
        $attrValCounts = [];
        $attrMeta = [];
        foreach ($candidates as $prod) {
            foreach ($prod['attributes'] as $attrId => $vals) {
                foreach ($vals as $v) {
                    $attrValCounts[$attrId][$v] = ($attrValCounts[$attrId][$v] ?? 0) + 1;
                }
            }
        }

        // Fetch attribute names for candidates
        $attributeFacets = [];
        if (!empty($attrValCounts)) {
            $attrIds = array_keys($attrValCounts);
            $aNameQuery = $db->query("
                SELECT a.attribute_id, ad.name, a.sort_order 
                FROM `" . DB_PREFIX . "attribute` a 
                JOIN `" . DB_PREFIX . "attribute_description` ad ON (a.attribute_id = ad.attribute_id AND ad.language_id = '" . (int)$languageId . "')
                WHERE a.attribute_id IN (" . implode(',', $attrIds) . ")
                ORDER BY a.sort_order ASC, ad.name ASC
            ");
            foreach ($aNameQuery->rows as $row) {
                $aid = (int)$row['attribute_id'];
                $valCount = count($attrValCounts[$aid] ?? []);
                // Strictly select attributes having between 2 and 12 distinct values
                if ($valCount >= 2 && $valCount <= 12) {
                    $attributeFacets[$aid] = [
                        'attribute_id'   => $aid,
                        'name'           => $row['name'],
                        'distinct_count' => $valCount,
                        'options'        => []
                    ];
                }
            }

            // Cap at top 5 attributes
            $attributeFacets = array_slice($attributeFacets, 0, 5, true);

            // Compute disjunctive counts for each attribute option
            foreach ($attributeFacets as $aid => &$facet) {
                $distinctValues = array_keys($attrValCounts[$aid] ?? []);
                $selectedForThisAttr = $reqAttrs[$aid] ?? [];

                foreach ($distinctValues as $val) {
                    $c = 0;
                    foreach ($candidates as $prod) {
                        // Exclude only this attribute group
                        $passOtherGroups = true;
                        foreach ($checkers as $gName => $predicate) {
                            if ($gName === 'attrs') {
                                // Check all OTHER attributes
                                foreach ($reqAttrs as $otherAid => $otherVals) {
                                    if ((int)$otherAid === $aid || empty($otherVals)) continue;
                                    $pVals = $prod['attributes'][$otherAid] ?? [];
                                    $hasMatch = false;
                                    foreach ($otherVals as $ov) {
                                        if (in_array($ov, $pVals, true)) { $hasMatch = true; break; }
                                    }
                                    if (!$hasMatch) { $passOtherGroups = false; break; }
                                }
                            } else {
                                if (!$predicate($prod)) { $passOtherGroups = false; break; }
                            }
                            if (!$passOtherGroups) break;
                        }

                        if ($passOtherGroups) {
                            $pVals = $prod['attributes'][$aid] ?? [];
                            if (in_array($val, $pVals, true)) {
                                $c++;
                            }
                        }
                    }

                    $facet['options'][] = [
                        'value'    => $val,
                        'label'    => $val,
                        'count'    => $c,
                        'selected' => in_array($val, $selectedForThisAttr, true),
                        'disabled' => $c === 0
                    ];
                }
                usort($facet['options'], fn($a, $b) => $b['count'] <=> $a['count']);
            }
            unset($facet);
        }

        // ==========================================
        // 8. ACTIVE FILTER CHIPS
        // ==========================================
        $activeChips = [];
        if ($reqStatus !== '') {
            $lbl = $reqStatus;
            foreach ($statusOptions as $opt) { if ($opt['key'] === $reqStatus) $lbl = $opt['label']; }
            $activeChips[] = ['type' => 'pb_status', 'label' => 'Status: ' . $lbl, 'val' => $reqStatus];
        }
        if ($reqPriceMin !== null || $reqPriceMax !== null) {
            $minLbl = $reqPriceMin !== null ? self::formatIndianMoney($reqPriceMin) : self::formatIndianMoney($catMinPrice);
            $maxLbl = $reqPriceMax !== null ? self::formatIndianMoney($reqPriceMax) : self::formatIndianMoney($catMaxPrice);
            $activeChips[] = ['type' => 'pb_price', 'label' => 'Price: ' . $minLbl . ' – ' . $maxLbl, 'val' => 'price'];
        }
        if ($reqMoq !== null) {
            $activeChips[] = ['type' => 'pb_moq', 'label' => 'MOQ ≤ ' . number_format($reqMoq), 'val' => (string)$reqMoq];
        }
        if ($reqSave !== null) {
            $activeChips[] = ['type' => 'pb_save', 'label' => 'Savings ≥ ' . $reqSave . '%', 'val' => (string)$reqSave];
        }
        foreach ($reqStates as $st) {
            $activeChips[] = ['type' => 'pb_state', 'label' => 'Hub: ' . ($stateNames[$st] ?? $st), 'val' => $st];
        }
        foreach ($reqGst as $rate) {
            $activeChips[] = ['type' => 'pb_gst', 'label' => 'GST: ' . $rate . '%', 'val' => (string)$rate];
        }
        if ($reqLead !== '') {
            $activeChips[] = ['type' => 'pb_lead', 'label' => 'Dispatch: ' . ($reqLead === '10d' ? 'Within 10 Days' : 'Within 15 Days'), 'val' => $reqLead];
        }
        foreach ($reqAttrs as $aid => $vals) {
            $aName = $attributeFacets[$aid]['name'] ?? 'Spec';
            foreach ($vals as $v) {
                $activeChips[] = ['type' => 'pb_attr', 'attr_id' => $aid, 'label' => $aName . ': ' . $v, 'val' => $v];
            }
        }

        // ==========================================
        // 9. CATEGORY REAL STATS
        // ==========================================
        $activePoolsCount = 0;
        $uniqueSuppliers = [];
        $minEntryPrice = PHP_INT_MAX;

        foreach ($candidates as $prod) {
            if (($prod['pool_status'] ?? '') === 'active') {
                $activePoolsCount++;
            }
            if (!empty($prod['seller_id'])) {
                $uniqueSuppliers[(int)$prod['seller_id']] = true;
            }
            $ep = (float)($prod['current_pool_price'] ?? 0);
            if ($ep > 0 && $ep < $minEntryPrice) {
                $minEntryPrice = $ep;
            }
        }

        $stats = [
            'open_pools'         => $activePoolsCount,
            'suppliers'          => count($uniqueSuppliers),
            'min_price'          => $minEntryPrice !== PHP_INT_MAX ? $minEntryPrice : 0,
            'min_price_formatted'=> $minEntryPrice !== PHP_INT_MAX ? self::formatIndianMoney($minEntryPrice) : '',
            'has_stats'          => $activePoolsCount > 0 && count($uniqueSuppliers) > 0 && $minEntryPrice !== PHP_INT_MAX
        ];

        return [
            'total'          => count($matchingProductIds),
            'product_ids'    => $matchingProductIds,
            'facets'         => [
                'status'     => $statusOptions,
                'moq'        => $moqOptions,
                'savings'    => $savingsOptions,
                'states'     => $stateOptions,
                'gst'        => $gstOptions,
                'lead'       => $leadOptions,
                'attributes' => array_values($attributeFacets)
            ],
            'active_filters' => $activeChips,
            'stats'          => $stats,
            'price_bounds'   => [
                'min' => $catMinPrice,
                'max' => $catMaxPrice,
                'current_min' => $reqPriceMin !== null ? $reqPriceMin : $catMinPrice,
                'current_max' => $reqPriceMax !== null ? $reqPriceMax : $catMaxPrice
            ]
        ];
    }

    /**
     * Sort Candidate Product IDs according to sort option with deterministic tie-breaker.
     *
     * @param array<int, array<string, mixed>> $candidates
     * @param array<int>                       $matchingIds
     * @param string                           $sortOption
     * @return array<int> Sorted product IDs
     */
    public static function sortProductIds(array $candidates, array $matchingIds, string $sortOption = 'p.sort_order-ASC'): array {
        if (count($matchingIds) <= 1) {
            return $matchingIds;
        }

        $items = [];
        foreach ($matchingIds as $id) {
            if (isset($candidates[$id])) {
                $items[] = $candidates[$id];
            }
        }

        usort($items, function($a, $b) use ($sortOption) {
            $tieBreaker = (int)$a['product_id'] <=> (int)$b['product_id'];

            switch ($sortOption) {
                case 'closing_soon':
                    // Shortest time left first
                    $cmp = (int)$a['seconds_left'] <=> (int)$b['seconds_left'];
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'most_filled':
                    // Highest fill % first
                    $cmp = (int)$b['fill_pct'] <=> (int)$a['fill_pct'];
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'savings_desc':
                    // Highest savings % first
                    $cmp = (int)$b['savings_pct'] <=> (int)$a['savings_pct'];
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'p.price-ASC':
                    $cmp = (float)$a['current_pool_price'] <=> (float)$b['current_pool_price'];
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'p.price-DESC':
                    $cmp = (float)$b['current_pool_price'] <=> (float)$a['current_pool_price'];
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'moq_asc':
                    $cmp = (int)$a['moq_target'] <=> (int)$b['moq_target'];
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'pd.name-ASC':
                    $cmp = strcasecmp((string)$a['name'], (string)$b['name']);
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'pd.name-DESC':
                    $cmp = strcasecmp((string)$b['name'], (string)$a['name']);
                    return $cmp !== 0 ? $cmp : $tieBreaker;

                case 'p.sort_order-ASC':
                default:
                    $cmp = (int)$a['sort_order'] <=> (int)$b['sort_order'];
                    return $cmp !== 0 ? $cmp : $tieBreaker;
            }
        });

        return array_column($items, 'product_id');
    }
}
