<?php
namespace Opencart\System\Library\Extension\Poolbuy;

/**
 * Class PricingService
 *
 * Single Source of Truth for all B2B group-buying pool & wholesale pricing across PoolBuy.
 * Governs tier normalization, tier validation, current unlock resolution,
 * next tier progression, GST resolution per HSN category, and exact line total math.
 *
 * All money math uses strict round(x, 2) / integer paise precision.
 */
class PricingService {
	public const SCALE = 2;

	/**
	 * Static in-memory cache for product tax class mappings
	 * @var array<int, int> [product_id => tax_class_id]
	 */
	private static array $product_tax_classes = [];

	/**
	 * Static in-memory cache for tax rates
	 * @var array<int, float> [tax_class_id => gst_rate]
	 */
	private static array $tax_class_rates = [
		11 => 5.0,
		12 => 12.0,
		13 => 18.0,
		14 => 28.0
	];

	/**
	 * Get GST Rate by Tax Class ID
	 *
	 * @param int $tax_class_id
	 *
	 * @return float
	 */
	public static function getGstRateByTaxClass(int $tax_class_id): float {
		return self::$tax_class_rates[$tax_class_id] ?? 18.0;
	}

	/**
	 * Preload Product Tax Classes (Batch Lookup)
	 *
	 * @param object $db OpenCart database adapter
	 *
	 * @return void
	 */
	public static function primeProductTaxClasses(object $db): void {
		if (!empty(self::$product_tax_classes)) {
			return;
		}

		$query = $db->query("SELECT product_id, tax_class_id FROM `" . DB_PREFIX . "product`");
		foreach ($query->rows as $row) {
			self::$product_tax_classes[(int)$row['product_id']] = (int)$row['tax_class_id'];
		}
	}

	/**
	 * Get GST Rate for a Product
	 *
	 * @param int         $product_id
	 * @param object|null $db
	 *
	 * @return float
	 */
	public static function getProductGstRate(int $product_id, ?object $db = null): float {
		if ($db !== null && empty(self::$product_tax_classes)) {
			self::primeProductTaxClasses($db);
		}

		$tax_class_id = self::$product_tax_classes[$product_id] ?? 13;
		return self::getGstRateByTaxClass($tax_class_id);
	}

	/**
	 * Normalize Tiers
	 *
	 * @param array<int, array<string, mixed>> $tiers
	 * @param float                            $base_price
	 * @param int                              $moq
	 * @param string                           $unit_label
	 *
	 * @return array<int, array{tier_index: int, min_qty: int, max_qty: int|null, price: float, savings_percent: int, range_text: string, price_formatted: string, unit_label: string}>
	 */
	public static function normaliseTiers(array $tiers, float $base_price = 0.0, int $moq = 1, string $unit_label = 'Units'): array {
		if (empty($tiers)) {
			return [];
		}

		$normalized = [];

		foreach ($tiers as $tier) {
			$max = $tier['max_qty'] ?? null;
			$price = round((float)($tier['price'] ?? 0.0), self::SCALE);
			$min = (int)($tier['min_qty'] ?? 0);

			$normalized[] = [
				'min_qty' => $min,
				'max_qty' => ($max === null || $max === '' || (int)$max === 0) ? null : (int)$max,
				'price'   => $price
			];
		}

		// Sort ascending by min_qty
		usort($normalized, static fn(array $a, array $b): int => $a['min_qty'] <=> $b['min_qty']);

		$result = [];
		$refBase = $base_price > 0 ? $base_price : ($normalized[0]['price'] ?? 0.0);
		$cleanUnit = !empty(trim($unit_label)) ? trim($unit_label) : 'Units';

		foreach ($normalized as $index => $t) {
			$min = $t['min_qty'];
			$max = $t['max_qty'];
			$price = $t['price'];

			$savingsPercent = 0;
			if ($refBase > 0 && $price < $refBase) {
				$savingsPercent = (int)round((($refBase - $price) / $refBase) * 100);
			}

			if ($max === null) {
				$rangeText = $min . '+ ' . $cleanUnit;
			} else {
				$rangeText = $min . '–' . $max . ' ' . $cleanUnit;
			}

			$result[] = [
				'tier_index'      => $index + 1,
				'min_qty'         => $min,
				'max_qty'         => $max,
				'price'           => $price,
				'savings_percent' => $savingsPercent,
				'range_text'      => $rangeText,
				'price_formatted' => self::formatMoney($price),
				'unit_label'      => $cleanUnit
			];
		}

		return $result;
	}

	/**
	 * Validate Tiers
	 *
	 * Invariants:
	 * 1. Tier 1 price must NEVER exceed direct catalogue base_price.
	 * 2. Tiers must be strictly descending in price.
	 * 3. Min quantities must be sequential without gaps or overlaps.
	 * 4. Final tier must be open-ended.
	 *
	 * @param array<int, array<string, mixed>> $tiers
	 * @param float                            $base_price
	 * @param int                              $moq
	 *
	 * @return array{valid: bool, errors: string[]}
	 */
	public static function validateTiers(array $tiers, float $base_price = 0.0, int $moq = 1): array {
		$errors = [];

		if (empty($tiers)) {
			return ['valid' => false, 'errors' => ['No pricing tiers configured.']];
		}

		$ladder = self::normaliseTiers($tiers, $base_price, $moq);
		$count = count($ladder);

		if ($moq > 1 && $ladder[0]['min_qty'] !== $moq) {
			$errors[] = sprintf('First tier minimum quantity (%d) must equal the product MOQ (%d).', $ladder[0]['min_qty'], $moq);
		}

		if ($base_price > 0 && $ladder[0]['price'] > $base_price) {
			$errors[] = sprintf(
				'Pool price must ALWAYS be <= direct-buy price. Tier 1 price (₹%.2f) exceeds direct catalogue price (₹%.2f).',
				$ladder[0]['price'],
				$base_price
			);
		}

		foreach ($ladder as $index => $tier) {
			$pos = $index + 1;

			if ($tier['min_qty'] < 1) {
				$errors[] = sprintf('Tier %d: minimum quantity must be at least 1.', $pos);
			}

			if ($tier['price'] <= 0) {
				$errors[] = sprintf('Tier %d: price must be greater than zero.', $pos);
			}

			if ($tier['max_qty'] !== null && $tier['max_qty'] < $tier['min_qty']) {
				$errors[] = sprintf('Tier %d: maximum quantity (%d) cannot be less than minimum quantity (%d).', $pos, $tier['max_qty'], $tier['min_qty']);
			}

			if ($tier['max_qty'] === null && $pos !== $count) {
				$errors[] = sprintf('Tier %d: only the final tier may be open-ended.', $pos);
			}

			if ($index > 0) {
				$prev = $ladder[$index - 1];

				if ($tier['price'] >= $prev['price']) {
					$errors[] = sprintf('Tier %d price (₹%.2f) must be strictly lower than Tier %d price (₹%.2f).', $pos, $tier['price'], $pos - 1, $prev['price']);
				}

				if ($prev['max_qty'] !== null) {
					if ($tier['min_qty'] <= $prev['max_qty']) {
						$errors[] = sprintf('Tier %d overlaps with Tier %d (min %d <= max %d).', $pos, $pos - 1, $tier['min_qty'], $prev['max_qty']);
					} elseif ($tier['min_qty'] > $prev['max_qty'] + 1) {
						$errors[] = sprintf('Gap detected between Tier %d (ended at %d) and Tier %d (starts at %d).', $pos - 1, $prev['max_qty'], $pos, $tier['min_qty']);
					}
				}
			}
		}

		if ($ladder[$count - 1]['max_qty'] !== null) {
			$errors[] = 'The final tier must be open-ended (e.g. 300+ units) to price all volume.';
		}

		return [
			'valid'  => empty($errors),
			'errors' => $errors
		];
	}

	/**
	 * Validate and Filter Tiers
	 *
	 * Returns normalized tiers if validation succeeds; otherwise logs an error with product ID
	 * and returns an empty array.
	 *
	 * @param array<int, array<string, mixed>> $tiers
	 * @param float                            $base_price
	 * @param int                              $moq
	 * @param int                              $product_id
	 * @param string                           $unit_label
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function validateAndFilterTiers(array $tiers, float $base_price = 0.0, int $moq = 1, int $product_id = 0, string $unit_label = 'Units'): array {
		$validation = self::validateTiers($tiers, $base_price, $moq);
		if (!$validation['valid']) {
			error_log(sprintf(
				'[PoolBuy PricingService] Tier validation failure for product #%d: %s',
				$product_id,
				implode('; ', $validation['errors'])
			));
			return [];
		}

		return self::normaliseTiers($tiers, $base_price, $moq, $unit_label);
	}

	/**
	 * Best Unlocked Tier
	 *
	 * @param array<int, array<string, mixed>> $tiers
	 * @param int                              $volume
	 *
	 * @return array{tier_index: int, min_qty: int, max_qty: int|null, price: float, savings_percent: int, range_text: string, price_formatted: string}|null
	 */
	public static function bestUnlockedTier(array $tiers, int $volume): ?array {
		$ladder = self::normaliseTiers($tiers);
		$best = null;

		foreach ($ladder as $tier) {
			if ($volume >= $tier['min_qty']) {
				$best = $tier;
			}
		}

		return $best;
	}

	/**
	 * Current Unit Price
	 *
	 * @param array<int, array<string, mixed>> $tiers
	 * @param int                              $volume
	 * @param float                            $fallback_price
	 *
	 * @return float
	 */
	public static function currentUnitPrice(array $tiers, int $volume, float $fallback_price = 0.0): float {
		$tier = self::bestUnlockedTier($tiers, $volume);
		if ($tier !== null) {
			return $tier['price'];
		}
		if (!empty($tiers)) {
			$ladder = self::normaliseTiers($tiers);
			return $ladder[0]['price'];
		}
		return round($fallback_price, self::SCALE);
	}

	/**
	 * Next Tier
	 *
	 * @param array<int, array<string, mixed>> $tiers
	 * @param int                              $current_volume
	 * @param float                            $current_price
	 *
	 * @return array{units_needed: int, unlock_price: float, unlock_price_formatted: string, savings_percent: int, range_text: string}|null
	 */
	public static function nextTier(array $tiers, int $current_volume, float $current_price = 0.0): ?array {
		$ladder = self::normaliseTiers($tiers);

		foreach ($ladder as $tier) {
			if ($current_volume < $tier['min_qty']) {
				$unitsNeeded = $tier['min_qty'] - $current_volume;
				$savingsPercent = $tier['savings_percent'];

				if ($current_price > 0 && $current_price > $tier['price']) {
					$savingsPercent = (int)round((($current_price - $tier['price']) / $current_price) * 100);
				}

				return [
					'units_needed'           => $unitsNeeded,
					'unlock_price'           => $tier['price'],
					'unlock_price_formatted' => self::formatMoney($tier['price']),
					'savings_percent'        => $savingsPercent,
					'range_text'             => $tier['range_text']
				];
			}
		}

		return null; // Already at or above top tier
	}

	/**
	 * Calculate Line Total
	 *
	 * Strictly calculates in paise / 2 decimals:
	 * Subtotal = unit_price * quantity
	 * GST = subtotal * (gst_rate / 100)
	 * Total = subtotal + GST
	 *
	 * @param float $unit_price
	 * @param int   $quantity
	 * @param float $gst_rate
	 * @param float $base_price
	 * @param int   $moq
	 *
	 * @return array<string, mixed>
	 */
	public static function calculateLineTotal(float $unit_price, int $quantity, float $gst_rate, float $base_price = 0.0, int $moq = 1): array {
		$isBelowMoq = $quantity < $moq;
		$moqError = $isBelowMoq ? sprintf('Quantity %d is below the Minimum Order Quantity (%d Units).', $quantity, $moq) : null;

		$unitPriceClean = round(max(0.0, $unit_price), self::SCALE);
		$basePriceClean = $base_price > 0 ? round($base_price, self::SCALE) : $unitPriceClean;

		$subtotal = round($quantity * $unitPriceClean, self::SCALE);
		$gstRateClean = round(max(0.0, $gst_rate), 2);
		$gstAmount = round($subtotal * ($gstRateClean / 100.0), self::SCALE);
		$total = round($subtotal + $gstAmount, self::SCALE);

		$baseSubtotal = round($quantity * $basePriceClean, self::SCALE);
		$savings = max(0.0, round($baseSubtotal - $subtotal, self::SCALE));
		$savingsPercent = $baseSubtotal > 0 ? (int)round(($savings / $baseSubtotal) * 100) : 0;

		return [
			'quantity'               => $quantity,
			'moq'                    => $moq,
			'is_below_moq'           => $isBelowMoq,
			'moq_error'              => $moqError,
			'unit_price'             => $unitPriceClean,
			'base_price'             => $basePriceClean,
			'subtotal'               => $subtotal,
			'gst_rate'               => $gstRateClean,
			'gst_amount'             => $gstAmount,
			'total'                  => $total,
			'savings'                => $savings,
			'savings_percent'        => $savingsPercent,
			'unit_price_formatted'   => self::formatMoney($unitPriceClean),
			'subtotal_formatted'     => self::formatMoney($subtotal),
			'gst_amount_formatted'   => self::formatMoney($gstAmount),
			'total_formatted'        => self::formatMoney($total),
			'savings_formatted'      => self::formatMoney($savings)
		];
	}

	/**
	 * Money formatting
	 *
	 * @param float  $amount
	 * @param string $symbol
	 *
	 * @return string
	 */
	public static function formatMoney(float $amount, string $symbol = '₹'): string {
		return $symbol . number_format($amount, 2, '.', ',');
	}
}
