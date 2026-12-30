<?php
namespace Opencart\Catalog\Model\Extension\Poolbuy\Poolbuy;

use Opencart\System\Library\Extension\Poolbuy\PoolCalculator;

/**
 * Class Reservation
 *
 * Buyer commitments. Reservations are deliberately not cart items: they only
 * become oc_order rows once a pool closes successfully, which is what makes
 * retroactive repricing and pool expiry safe.
 *
 * @package Opencart\Catalog\Model\Extension\Poolbuy\Poolbuy
 */
class Reservation extends \Opencart\System\Engine\Model {
	/**
	 * Statuses in which a reservation still holds units in the pool.
	 */
	private const HOLDING = "'pending', 'confirmed', 'converted'";

	/**
	 * Open commitments and pending invoices share product stock across pools.
	 *
	 * @param int[] $product_ids
	 *
	 * @return array<int, int>
	 */
	public function getHeldQuantities(array $product_ids): array {
		$ids = array_unique(array_map('intval', $product_ids));

		if (!$ids) {
			return [];
		}

		// OpenCart deducts stock when an order enters processing or completion.
		// Pending invoices still hold units even after their pool is fulfilled.
		$deducted = array_map('intval', array_merge((array)$this->config->get('config_processing_status'), (array)$this->config->get('config_complete_status')));
		$pending = (int)$this->config->get('config_order_status_id') ?: ((int)$this->config->get('config_processing_status_id') ?: 1);
		$waiting = in_array($pending, $deducted, true) ? '0' : '0,' . $pending;

		$sql = "SELECT p.`product_id`, SUM(r.`quantity`) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` r";
		$sql .= " INNER JOIN `" . DB_PREFIX . "poolbuy_pool` p ON (p.`pool_id` = r.`pool_id`)";
		$sql .= " LEFT JOIN `" . DB_PREFIX . "order` o ON (o.`order_id` = r.`order_id`)";
		$sql .= " LEFT JOIN `" . DB_PREFIX . "poolbuy_payment` pm ON (pm.`order_id` = r.`order_id` AND pm.`reservation_id` = r.`reservation_id`)";
		$sql .= " WHERE p.`product_id` IN (" . implode(',', $ids) . ")";
		$sql .= " AND ((p.`status` IN ('active', 'reached', 'closed') AND r.`status` IN ('pending', 'confirmed'))";
		$sql .= " OR (r.`status` = 'converted' AND o.`order_status_id` IN (" . $waiting . ") AND pm.`status` IN ('pending', 'paid')))";

		$query = $this->db->query($sql . " GROUP BY p.`product_id`");
		$held = [];

		foreach ($query->rows as $row) {
			$held[(int)$row['product_id']] = (int)$row['total'];
		}

		return $held;
	}

	/**
	 * Add Reservation
	 *
	 * Creates a commitment atomically.
	 *
	 * Concurrency is the whole point of this method. Two buyers racing for the
	 * last units of a pool must not both succeed, so the pool row is locked with
	 * SELECT ... FOR UPDATE, the authoritative reserved total is recomputed from
	 * the reservation rows themselves (never trusting the cached column), and the
	 * quantity is re-checked inside the same transaction. On any failure the
	 * transaction is rolled back and nothing is left half written.
	 *
	 * @param int                  $pool_id
	 * @param int                  $customer_id
	 * @param int                  $quantity
	 * @param array<string, mixed> $data        address_id, shipping_method, unit_price
	 *
	 * @return array{success: bool, error: string, reservation_id: int, reference: string, reserved_qty: int}
	 */
	public function addReservation(int $pool_id, int $customer_id, int $quantity, array $data = []): array {
		$result = [
			'success'        => false,
			'error'          => '',
			'reservation_id' => 0,
			'reference'      => '',
			'reserved_qty'   => 0
		];

		if ($pool_id <= 0 || $customer_id <= 0 || $quantity <= 0) {
			$result['error'] = 'invalid';

			return $result;
		}

		$this->db->query("START TRANSACTION");

		try {
			// Lock the pool row for the duration of the transaction
			$pool = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_pool` WHERE `pool_id` = '" . (int)$pool_id . "' FOR UPDATE");

			if (!$pool->num_rows) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'not_found';

				return $result;
			}

			$pool_info = $pool->row;

			// Only an active pool inside its window accepts commitments
			if ((string)$pool_info['status'] !== 'active' || strtotime((string)$pool_info['date_start']) > time() || strtotime((string)$pool_info['date_end']) <= time()) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'closed';

				return $result;
			}

			// Serialize pools sharing a product before the first consistent read.
			$product_id = (int)$pool_info['product_id'];
			$product = $this->db->query("SELECT `quantity`, `subtract`, `status` FROM `" . DB_PREFIX . "product` WHERE `product_id` = '" . (int)$product_id . "' FOR UPDATE");

			if (!$product->num_rows || !$product->row['status']) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'closed';

				return $result;
			}

			if ($product->row['subtract']) {
				$held = $this->getHeldQuantities([$product_id]);

				if ($quantity > (int)$product->row['quantity'] - ($held[$product_id] ?? 0)) {
					$this->db->query("ROLLBACK");

					$result['error'] = 'stock_changed';

					return $result;
				}
			}

			// Authoritative total, recomputed from the rows rather than the cache
			$sum = $this->db->query("SELECT COALESCE(SUM(`quantity`), 0) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `pool_id` = '" . (int)$pool_id . "' AND `status` IN (" . self::HOLDING . ")");

			$reserved = (int)$sum->row['total'];
			$moq = (int)$pool_info['moq_target'];
			$available = max(0, $moq - $reserved);

			if ($available <= 0) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'full';

				return $result;
			}

			if ($quantity > $available) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'too_many';
				$result['reserved_qty'] = $reserved;

				return $result;
			}

			$min = max(1, (int)$pool_info['min_qty_per_buyer']);
			$max = max(0, (int)$pool_info['max_qty_per_buyer']);

			if ($quantity < $min) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'below_min';

				return $result;
			}

			if ($max > 0 && $quantity > $max) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'above_max';

				return $result;
			}

			// One active commitment per buyer per pool. The database also enforces
			// this via a unique key on the generated active_customer_id column, so
			// this check is the friendly message rather than the guarantee.
			$existing = $this->db->query("SELECT `reservation_id` FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `pool_id` = '" . (int)$pool_id . "' AND `customer_id` = '" . (int)$customer_id . "' AND `status` IN ('pending', 'confirmed')");

			if ($existing->num_rows) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'already_joined';

				return $result;
			}

			// The controller's cached tier list may predate another commitment.
			$tiers = $this->db->query("SELECT `tier_id`, `min_qty`, `max_qty`, `price` FROM `" . DB_PREFIX . "poolbuy_pool_tier` WHERE `pool_id` = '" . (int)$pool_id . "' ORDER BY `min_qty` ASC FOR UPDATE")->rows;
			$unit_price = PoolCalculator::quoteUnitPrice($tiers, $reserved, $quantity) ?? (PoolCalculator::normaliseTiers($tiers)[0]['price'] ?? 0.0);

			if ($unit_price <= 0 || $unit_price !== round((float)($data['unit_price'] ?? 0), PoolCalculator::SCALE)) {
				$this->db->query("ROLLBACK");

				$result['error'] = 'quote_changed';

				return $result;
			}

			$reference = $this->generateReference();
			$shipping_method = isset($data['shipping_method']) && is_array($data['shipping_method']) ? $data['shipping_method'] : [];

			$sql = "INSERT INTO `" . DB_PREFIX . "poolbuy_reservation` SET";
			$sql .= " `pool_id` = '" . (int)$pool_id . "',";
			$sql .= " `customer_id` = '" . (int)$customer_id . "',";
			$sql .= " `quantity` = '" . (int)$quantity . "',";
			$sql .= " `unit_price_locked` = '" . $unit_price . "',";
			$sql .= " `status` = 'confirmed',";
			$sql .= " `address_id` = '" . (int)($data['address_id'] ?? 0) . "',";
			$sql .= " `shipping_method` = '" . $this->db->escape((string)json_encode($shipping_method)) . "',";
			$sql .= " `shipping_cost` = '" . round((float)($data['shipping_cost'] ?? 0), 4) . "',";
			// Which promotion discounted this commitment, and by how much. The amount
			// is recomputed by the caller from the promotion row, never posted.
			$sql .= " `promotion_id` = '" . (int)($data['promotion_id'] ?? 0) . "',";
			$sql .= " `discount_total` = '" . round(max(0.0, (float)($data['discount_total'] ?? 0)), 4) . "',";
			$sql .= " `reference` = '" . $this->db->escape($reference) . "',";
			$sql .= " `date_added` = NOW(), `date_modified` = NOW()";

			$this->db->query($sql);

			$reservation_id = $this->db->getLastId();

			// Revalidate the original discount under lock and claim it before commit.
			$promotion_id = (int)($data['promotion_id'] ?? 0);
			$discount = round((float)($data['discount_total'] ?? 0), PoolCalculator::SCALE);

			if ($promotion_id > 0 || $discount > 0) {
				$offer = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_promotion` WHERE `promotion_id` = '" . (int)$promotion_id . "' AND (`pool_id` = '" . (int)$pool_id . "' OR (`scope` = 'buyer' AND `pool_id` = '0')) FOR UPDATE");
				$resolved = PoolCalculator::resolveDiscount($offer->row, $quantity, $quantity * $unit_price);

				if (!$resolved['valid'] || $resolved['discount'] !== $discount || !$this->model_extension_poolbuy_poolbuy_promotion->claim($promotion_id, $reservation_id, $customer_id, $discount)) {
					$this->db->query("ROLLBACK");

					$result['error'] = 'quote_changed';

					return $result;
				}
			}

			// Refresh the cached total from the rows, so the cache can never drift
			$new_total = $reserved + $quantity;

			$this->db->query("UPDATE `" . DB_PREFIX . "poolbuy_pool` SET `reserved_qty` = '" . (int)$new_total . "', `date_modified` = NOW() WHERE `pool_id` = '" . (int)$pool_id . "'");

			// Audit trail. No identifying detail is stored in the payload beyond the
			// customer id column itself, which the storefront never exposes.
			$this->db->query("INSERT INTO `" . DB_PREFIX . "poolbuy_pool_event` SET `pool_id` = '" . (int)$pool_id . "', `customer_id` = '" . (int)$customer_id . "', `type` = 'reservation_added', `payload` = '" . $this->db->escape((string)json_encode(['quantity' => $quantity, 'reference' => $reference, 'reserved_qty' => $new_total])) . "', `date_added` = NOW()");

			$this->db->query("COMMIT");

			$result['success'] = true;
			$result['reservation_id'] = $reservation_id;
			$result['reference'] = $reference;
			$result['reserved_qty'] = $new_total;

			return $result;
		} catch (\Throwable $e) {
			$this->db->query("ROLLBACK");

			$this->log->write('PoolBuy reservation failed: ' . $e->getMessage());

			$result['error'] = 'exception';

			return $result;
		}
	}

	/**
	 * Cancel Reservation
	 *
	 * Releases a buyer's own commitment and recomputes the pool total. Scoped by
	 * customer id so one buyer can never cancel another's reservation.
	 *
	 * @param int $reservation_id
	 * @param int $customer_id
	 *
	 * @return bool
	 */
	public function cancelReservation(int $reservation_id, int $customer_id): bool {
		// Resolve the pool before opening a transaction. Recheck ownership under lock.
		$query = $this->db->query("SELECT `pool_id` FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `reservation_id` = '" . (int)$reservation_id . "' AND `customer_id` = '" . (int)$customer_id . "'");

		if (!$query->num_rows) {
			return false;
		}

		$pool_id = (int)$query->row['pool_id'];

		$this->db->query("START TRANSACTION");

		try {
			// Match addReservation's lock order so concurrent joins and withdrawals
			// cannot overwrite each other's totals or withdraw after pool closure.
			$pool = $this->db->query("SELECT `status` FROM `" . DB_PREFIX . "poolbuy_pool` WHERE `pool_id` = '" . (int)$pool_id . "' FOR UPDATE");

			if (!$pool->num_rows || $pool->row['status'] !== 'active') {
				$this->db->query("ROLLBACK");

				return false;
			}

			$current = $this->db->query("SELECT `status`, `quantity` FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `reservation_id` = '" . (int)$reservation_id . "' AND `customer_id` = '" . (int)$customer_id . "' AND `pool_id` = '" . (int)$pool_id . "' FOR UPDATE");

			if (!$current->num_rows || $current->row['status'] !== 'confirmed') {
				$this->db->query("ROLLBACK");

				return false;
			}

			$reservation = $current->row;

			$this->db->query("UPDATE `" . DB_PREFIX . "poolbuy_reservation` SET `status` = 'cancelled', `date_modified` = NOW() WHERE `reservation_id` = '" . (int)$reservation_id . "' AND `customer_id` = '" . (int)$customer_id . "'");

			// Withdrawing gives any promotion redemption back, so a buyer who joins
			// and leaves does not permanently burn one of a limited code's uses.
			$redemptions = $this->db->query("SELECT `promotion_id` FROM `" . DB_PREFIX . "poolbuy_promotion_redemption` WHERE `reservation_id` = '" . (int)$reservation_id . "'")->rows;

			foreach ($redemptions as $redemption) {
				$this->db->query("UPDATE `" . DB_PREFIX . "poolbuy_promotion` SET `redemptions_used` = GREATEST(0, `redemptions_used` - 1), `date_modified` = NOW() WHERE `promotion_id` = '" . (int)$redemption['promotion_id'] . "'");
			}

			$this->db->query("DELETE FROM `" . DB_PREFIX . "poolbuy_promotion_redemption` WHERE `reservation_id` = '" . (int)$reservation_id . "'");
			$this->db->query("UPDATE `" . DB_PREFIX . "poolbuy_reservation` SET `promotion_id` = '0', `discount_total` = '0.0000' WHERE `reservation_id` = '" . (int)$reservation_id . "'");

			$sum = $this->db->query("SELECT COALESCE(SUM(`quantity`), 0) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `pool_id` = '" . (int)$pool_id . "' AND `status` IN (" . self::HOLDING . ")");

			$this->db->query("UPDATE `" . DB_PREFIX . "poolbuy_pool` SET `reserved_qty` = '" . (int)$sum->row['total'] . "', `date_modified` = NOW() WHERE `pool_id` = '" . (int)$pool_id . "'");

			$this->db->query("INSERT INTO `" . DB_PREFIX . "poolbuy_pool_event` SET `pool_id` = '" . (int)$pool_id . "', `customer_id` = '" . (int)$customer_id . "', `type` = 'reservation_cancelled', `payload` = '" . $this->db->escape((string)json_encode(['quantity' => (int)$reservation['quantity']])) . "', `date_added` = NOW()");

			$this->db->query("COMMIT");

			return true;
		} catch (\Throwable $e) {
			$this->db->query("ROLLBACK");

			$this->log->write('PoolBuy cancellation failed: ' . $e->getMessage());

			return false;
		}
	}

	/**
	 * Clear Discount
	 *
	 * Strips a promotion from a commitment. Used when the redemption could not be
	 * claimed after all - for example another buyer took the last one between the
	 * quote and the commit. The commitment itself stays valid; it simply is not
	 * discounted, and the caller tells the buyer so.
	 *
	 * @param int $reservation_id
	 *
	 * @return void
	 */
	public function clearDiscount(int $reservation_id): void {
		$this->db->query("UPDATE `" . DB_PREFIX . "poolbuy_reservation` SET `promotion_id` = '0', `discount_total` = '0.0000', `date_modified` = NOW() WHERE `reservation_id` = '" . (int)$reservation_id . "'");
	}

	/**
	 * Get Reservation By Pool And Customer
	 *
	 * @param int $pool_id
	 * @param int $customer_id
	 *
	 * @return array<string, mixed>
	 */
	public function getActiveReservation(int $pool_id, int $customer_id): array {
		$query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `pool_id` = '" . (int)$pool_id . "' AND `customer_id` = '" . (int)$customer_id . "' AND `status` IN ('pending', 'confirmed')");

		return $query->row;
	}

	/**
	 * Get Reservation
	 *
	 * Always scoped by customer so a crafted reservation_id cannot read another
	 * buyer's commitment.
	 *
	 * @param int $reservation_id
	 * @param int $customer_id
	 *
	 * @return array<string, mixed>
	 */
	public function getReservation(int $reservation_id, int $customer_id): array {
		$query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `reservation_id` = '" . (int)$reservation_id . "' AND `customer_id` = '" . (int)$customer_id . "'");

		return $query->row;
	}

	/**
	 * Get Reservations By Customer
	 *
	 * @param int                  $customer_id
	 * @param array<string, mixed> $data        filter_status, start, limit
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function getReservationsByCustomer(int $customer_id, array $data = []): array {
		$sql = "SELECT r.*, p.`title`, p.`reference` AS `pool_reference`, p.`moq_target`, p.`reserved_qty`,";
		$sql .= " p.`status` AS `pool_status`, p.`unit_label`, p.`date_end`, p.`product_id`, p.`allow_full_moq_buy`,";
		$sql .= " p.`min_qty_per_buyer`, p.`max_qty_per_buyer`, p.`retro_pricing`,";
		$sql .= " pd.`name` AS `product_name`, pr.`image` AS `product_image`, pr.`price` AS `retail_price`,";
		$sql .= " s.`name` AS `seller_name`, s.`location` AS `seller_location`, s.`gst_verified`, s.`verified_seller`";
		$sql .= " FROM `" . DB_PREFIX . "poolbuy_reservation` r";
		$sql .= " LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` p ON (r.`pool_id` = p.`pool_id`)";
		$sql .= " LEFT JOIN `" . DB_PREFIX . "product` pr ON (p.`product_id` = pr.`product_id`)";
		$sql .= " LEFT JOIN `" . DB_PREFIX . "product_description` pd ON (p.`product_id` = pd.`product_id` AND pd.`language_id` = '" . (int)$this->config->get('config_language_id') . "')";
		$sql .= " LEFT JOIN `" . DB_PREFIX . "poolbuy_seller` s ON (p.`seller_id` = s.`seller_id`)";
		$sql .= " WHERE r.`customer_id` = '" . (int)$customer_id . "'";

		if (!empty($data['filter_status'])) {
			if ($data['filter_status'] === 'active') {
				$sql .= " AND r.`status` IN ('pending', 'confirmed') AND p.`status` IN ('active', 'reached', 'closed')";
			} elseif ($data['filter_status'] === 'completed') {
				$sql .= " AND (r.`status` = 'converted' OR p.`status` = 'fulfilled')";
			} elseif ($data['filter_status'] === 'cancelled') {
				$sql .= " AND (r.`status` IN ('cancelled', 'released') OR p.`status` IN ('expired', 'cancelled'))";
			}
		}

		$sql .= " ORDER BY r.`date_added` DESC";

		if (isset($data['start']) || isset($data['limit'])) {
			$start = max(0, (int)($data['start'] ?? 0));
			$limit = (int)($data['limit'] ?? 10);

			if ($limit < 1) {
				$limit = 10;
			}

			$sql .= " LIMIT " . $start . "," . $limit;
		}

		$query = $this->db->query($sql);

		return $query->rows;
	}

	/**
	 * Get Total Reservations By Customer
	 *
	 * @param int                  $customer_id
	 * @param array<string, mixed> $data
	 *
	 * @return int
	 */
	public function getTotalReservationsByCustomer(int $customer_id, array $data = []): int {
		$sql = "SELECT COUNT(*) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` r";
		$sql .= " LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` p ON (r.`pool_id` = p.`pool_id`)";
		$sql .= " WHERE r.`customer_id` = '" . (int)$customer_id . "'";

		if (!empty($data['filter_status'])) {
			if ($data['filter_status'] === 'active') {
				$sql .= " AND r.`status` IN ('pending', 'confirmed') AND p.`status` IN ('active', 'reached', 'closed')";
			} elseif ($data['filter_status'] === 'completed') {
				$sql .= " AND (r.`status` = 'converted' OR p.`status` = 'fulfilled')";
			} elseif ($data['filter_status'] === 'cancelled') {
				$sql .= " AND (r.`status` IN ('cancelled', 'released') OR p.`status` IN ('expired', 'cancelled'))";
			}
		}

		$query = $this->db->query($sql);

		return (int)$query->row['total'];
	}

	/**
	 * Get Customer Statistics
	 *
	 * Figures for the buyer dashboard, all scoped to one customer.
	 *
	 * @param int $customer_id
	 *
	 * @return array<string, mixed>
	 */
	public function getCustomerStatistics(int $customer_id): array {
		$active = $this->db->query("SELECT COUNT(*) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` r LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` p ON (r.`pool_id` = p.`pool_id`) WHERE r.`customer_id` = '" . (int)$customer_id . "' AND r.`status` IN ('pending', 'confirmed') AND p.`status` IN ('active', 'reached', 'closed')");

		$week = $this->db->query("SELECT COUNT(*) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `customer_id` = '" . (int)$customer_id . "' AND `status` IN ('pending', 'confirmed', 'converted') AND `date_added` >= (NOW() - INTERVAL 7 DAY)");

		$completed = $this->db->query("SELECT COUNT(*) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` r LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` p ON (r.`pool_id` = p.`pool_id`) WHERE r.`customer_id` = '" . (int)$customer_id . "' AND (r.`status` = 'converted' OR p.`status` = 'fulfilled')");

		$failed = $this->db->query("SELECT COUNT(*) AS `total` FROM `" . DB_PREFIX . "poolbuy_reservation` r LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` p ON (r.`pool_id` = p.`pool_id`) WHERE r.`customer_id` = '" . (int)$customer_id . "' AND (r.`status` IN ('cancelled', 'released') OR p.`status` IN ('expired', 'cancelled'))");

		// Spend and savings only count commitments with a locked price, since a
		// reservation still waiting on repricing has no final figure yet.
		$spend = $this->db->query("SELECT COALESCE(SUM(r.`quantity` * r.`unit_price_locked`), 0) AS `total`, COALESCE(SUM(r.`quantity` * GREATEST(pr.`price` - r.`unit_price_locked`, 0)), 0) AS `saving` FROM `" . DB_PREFIX . "poolbuy_reservation` r LEFT JOIN `" . DB_PREFIX . "poolbuy_pool` p ON (r.`pool_id` = p.`pool_id`) LEFT JOIN `" . DB_PREFIX . "product` pr ON (p.`product_id` = pr.`product_id`) WHERE r.`customer_id` = '" . (int)$customer_id . "' AND r.`status` IN ('pending', 'confirmed', 'converted') AND YEAR(r.`date_added`) = YEAR(NOW())");

		$completed_total = (int)$completed->row['total'];
		$failed_total = (int)$failed->row['total'];
		$settled = $completed_total + $failed_total;

		return [
			'active_pools'     => (int)$active->row['total'],
			'joined_this_week' => (int)$week->row['total'],
			'completed_pools'  => $completed_total,
			'fulfilment_rate'  => $settled > 0 ? round(($completed_total / $settled) * 100, 1) : 0.0,
			'spend_ytd'        => (float)$spend->row['total'],
			'saving_ytd'       => (float)$spend->row['saving']
		];
	}

	/**
	 * Generate Reference
	 *
	 * A human quotable transaction reference. Retried on the astronomically
	 * unlikely collision because the column is unique.
	 *
	 * @return string
	 */
	private function generateReference(): string {
		for ($attempt = 0; $attempt < 5; $attempt++) {
			$reference = 'TX-' . strtoupper(bin2hex(random_bytes(4)));

			$query = $this->db->query("SELECT `reservation_id` FROM `" . DB_PREFIX . "poolbuy_reservation` WHERE `reference` = '" . $this->db->escape($reference) . "'");

			if (!$query->num_rows) {
				return $reference;
			}
		}

		return 'TX-' . strtoupper(bin2hex(random_bytes(8)));
	}
}
