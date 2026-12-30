<?php
// Only for a fresh, isolated MariaDB fixture. No storefront configuration is loaded.
use Opencart\Catalog\Model\Extension\Poolbuy\Poolbuy\Promotion;
use Opencart\Catalog\Model\Extension\Poolbuy\Poolbuy\Reservation;
use Opencart\System\Engine\Registry;
use Opencart\System\Library\DB\MySQLi as StoreConnection;

require __DIR__ . '/../../upload/system/engine/registry.php';
require __DIR__ . '/../../upload/system/engine/model.php';
require __DIR__ . '/../../upload/system/library/db/mysqli.php';
require __DIR__ . '/../../upload/extension/poolbuy/catalog/model/poolbuy/reservation.php';

require __DIR__ . '/../../upload/extension/poolbuy/catalog/model/poolbuy/promotion.php';
require __DIR__ . '/../../upload/extension/poolbuy/system/library/pool_calculator.php';

define('DB_PREFIX', 'case_');

function verifyResult(bool $condition, string $message): void {
	if (!$condition) {
		throw new RuntimeException($message);
	}
}

class PausedConnection extends StoreConnection {
	public function query(string $sql): mixed {
		if ($sql === 'START TRANSACTION') {
			Fiber::suspend('before transaction');
		}

		return parent::query($sql);
	}
}

function reservationModel(StoreConnection $connection): Reservation {
	$registry = new Registry();
	$registry->set('db', $connection);
	$registry->set('config', new class {
		public function get(string $key): mixed {
			return match ($key) {
				'config_order_status_id' => 1,
				'config_processing_status' => [2],
				'config_complete_status' => [5],
				default => null
			};
		}
	});
	$registry->set('model_extension_poolbuy_poolbuy_promotion', new Promotion($registry));
	$registry->set('log', new class {
		public function write(string $message): void {
			throw new RuntimeException($message);
		}
	});

	return new Reservation($registry);
}

$port = (int)getenv('RESERVATION_TEST_PORT');
verifyResult($port > 0, 'Missing test port');
$args = ['127.0.0.1', 'fixture', 'temporary_ci_only', 'reservation_test', $port];
$db = new StoreConnection(...$args);
$first = reservationModel(new PausedConnection(...$args));
$second = reservationModel($db);

$tables = [
	'pool' => 'pool_id INT PRIMARY KEY, status VARCHAR(24), reserved_qty INT, date_modified DATETIME',
	'reservation' => 'reservation_id INT PRIMARY KEY, pool_id INT, customer_id INT, status VARCHAR(24), quantity INT, promotion_id INT, discount_total DECIMAL(12,4), date_modified DATETIME',
	'promotion' => 'promotion_id INT PRIMARY KEY, redemptions_used INT, date_modified DATETIME',
	'promotion_redemption' => 'reservation_id INT PRIMARY KEY, promotion_id INT',
	'pool_event' => 'pool_id INT, customer_id INT, type VARCHAR(50), payload TEXT, date_added DATETIME'
];

foreach ($tables as $name => $columns) {
	$db->query("CREATE TABLE case_poolbuy_" . $name . " (" . $columns . ") ENGINE=InnoDB");
}

$db->query("INSERT INTO case_poolbuy_pool VALUES (1, 'active', 10, NOW())");
$db->query("INSERT INTO case_poolbuy_reservation VALUES (1, 1, 10, 'confirmed', 4, 3, 15, NOW()), (2, 1, 20, 'confirmed', 6, 0, 0, NOW())");
$db->query("INSERT INTO case_poolbuy_promotion VALUES (3, 2, NOW())");
$db->query("INSERT INTO case_poolbuy_promotion_redemption VALUES (1, 3)");

verifyResult(!$second->cancelReservation(1, 20), 'Wrong owner was able to cancel');
$retry = new Fiber(fn() => $first->cancelReservation(1, 10));
verifyResult($retry->start() === 'before transaction', 'Missing synchronization point');
verifyResult($second->cancelReservation(1, 10), 'First cancellation failed');
$retry->resume();
verifyResult(!$retry->getReturn(), 'Both cancellations succeeded');
verifyResult((int)$db->query("SELECT redemptions_used FROM case_poolbuy_promotion")->row['redemptions_used'] === 1, 'Promotion redemption count mismatch');
verifyResult(!$db->query("SELECT * FROM case_poolbuy_promotion_redemption")->num_rows, 'Redemption not released');
verifyResult((int)$db->query("SELECT reserved_qty FROM case_poolbuy_pool")->row['reserved_qty'] === 6, 'Remaining quantity mismatch');

$closing = new Fiber(fn() => $first->cancelReservation(2, 20));
verifyResult($closing->start() === 'before transaction', 'Missing closure synchronization point');
$db->query("UPDATE case_poolbuy_pool SET status = 'closed' WHERE pool_id = 1");
$closing->resume();
verifyResult(!$closing->getReturn(), 'Closed pool allowed cancellation');
verifyResult($db->query("SELECT status FROM case_poolbuy_reservation WHERE reservation_id = 2")->row['status'] === 'confirmed', 'Lost confirmed reservation');
verifyResult($db->query("SELECT * FROM case_poolbuy_pool_event WHERE type = 'reservation_cancelled'")->num_rows === 1, 'Duplicate cancellation event');
echo "Ownership, duplicate cancellation, promotion, capacity, pool closure and event checks passed.\n";

$db->query("CREATE TABLE case_order (order_id INT PRIMARY KEY, order_status_id INT) ENGINE=InnoDB");
$db->query("CREATE TABLE case_poolbuy_payment (order_id INT PRIMARY KEY, reservation_id INT, status VARCHAR(24)) ENGINE=InnoDB");
$db->query("CREATE TABLE case_product (product_id INT PRIMARY KEY, quantity INT, subtract INT, status INT) ENGINE=InnoDB");
$db->query("INSERT INTO case_product VALUES (10, 5, 1, 1), (11, 0, 0, 1)");
$db->query("ALTER TABLE case_poolbuy_pool ADD product_id INT, ADD date_start DATETIME, ADD date_end DATETIME, ADD moq_target INT DEFAULT 10, ADD min_qty_per_buyer INT DEFAULT 1, ADD max_qty_per_buyer INT DEFAULT 0");
$db->query("ALTER TABLE case_poolbuy_reservation MODIFY reservation_id INT AUTO_INCREMENT, ADD order_id INT DEFAULT 0, ADD unit_price_locked DECIMAL(15,4), ADD address_id INT, ADD shipping_method TEXT, ADD shipping_cost DECIMAL(15,4), ADD reference VARCHAR(40), ADD date_added DATETIME");
$db->query("ALTER TABLE case_poolbuy_promotion ADD pool_id INT DEFAULT 0, ADD scope VARCHAR(10) DEFAULT 'buyer', ADD max_redemptions INT, ADD status INT DEFAULT 1, ADD type VARCHAR(16) DEFAULT 'fixed', ADD value DECIMAL(15,4) DEFAULT 5");
$db->query("ALTER TABLE case_poolbuy_promotion_redemption ADD redemption_id INT AUTO_INCREMENT UNIQUE, ADD customer_id INT, ADD discount_amount DECIMAL(15,4), ADD date_added DATETIME");
$db->query("INSERT INTO case_poolbuy_promotion (promotion_id, redemptions_used, max_redemptions) VALUES (4, 0, 1)");

foreach ([2 => 10, 3 => 10, 4 => 11] as $pool_id => $product_id) {
	$db->query("INSERT INTO case_poolbuy_pool (pool_id, status, reserved_qty, product_id, date_start, date_end) VALUES (" . $pool_id . ", 'active', 0, " . $product_id . ", NOW() - INTERVAL 1 DAY, NOW() + INTERVAL 1 DAY)");
}

$db->query("CREATE TABLE case_poolbuy_pool_tier (tier_id INT AUTO_INCREMENT PRIMARY KEY, pool_id INT, min_qty INT, max_qty INT, price DECIMAL(15,4)) ENGINE=InnoDB");
$db->query("INSERT INTO case_poolbuy_pool_tier (pool_id, min_qty, max_qty, price) VALUES (2, 1, NULL, 20), (3, 1, NULL, 20), (4, 1, NULL, 20)");

$plain = ['unit_price' => 20.0];
$discounted = $plain + ['promotion_id' => 4, 'discount_total' => 5.0];
$competing = new Fiber(fn() => $first->addReservation(3, 42, 3, $plain));
verifyResult($competing->start() === 'before transaction', 'Missing join synchronization point');
$winner = $second->addReservation(2, 41, 3, $discounted);
verifyResult($winner['success'] && $winner['reserved_qty'] === 3, 'Discounted reservation failed');
$competing->resume();
verifyResult($competing->getReturn()['error'] === 'stock_changed', 'Two pools oversold the same product');
verifyResult($second->addReservation(2, 41, 1, $plain)['error'] === 'already_joined', 'Duplicate commitment');
verifyResult($second->addReservation(3, 42, 2, $discounted)['error'] === 'quote_changed', 'Lost discount accepted');
verifyResult(!$db->query("SELECT * FROM case_poolbuy_reservation WHERE pool_id = 3")->num_rows, 'Failed discount left a reservation');
verifyResult(!$db->query("SELECT * FROM case_poolbuy_pool_event WHERE pool_id = 3")->num_rows, 'Failed discount left an event');
verifyResult($second->addReservation(3, 42, 2, $plain)['success'], 'Last available units could not be reserved');
verifyResult($second->cancelReservation($winner['reservation_id'], 41), 'Unable to release stock and promotion');
verifyResult($second->addReservation(2, 43, 3, $discounted)['success'], 'Released stock or promotion not reusable');
verifyResult($second->addReservation(4, 44, 1, $discounted)['error'] === 'quote_changed', 'Promotion ceiling ignored');
verifyResult($second->addReservation(4, 44, 10, $plain)['success'], 'Untracked product incorrectly blocked');
verifyResult($second->addReservation(4, 45, 1, $plain)['error'] === 'full', 'Pool limit ignored');
$db->query("UPDATE case_poolbuy_pool SET date_start = NOW() + INTERVAL 1 HOUR WHERE pool_id = 4");
verifyResult($second->addReservation(4, 45, 1, $plain)['error'] === 'closed', 'Future pool accepted');
echo "Stock sharing, retries, discount rollback, release and pool limits passed.\n";

verifyResult($second->getHeldQuantities([]) === [], 'Empty product batch failed');
$held = $second->getHeldQuantities([10, 11, 10]);
verifyResult($held[10] === 5 && $held[11] === 10, 'Shared availability mismatch');

$db->query("INSERT INTO case_product VALUES (12, 15, 1, 1)");
$db->query("INSERT INTO case_poolbuy_pool (pool_id, status, reserved_qty, product_id, date_start, date_end) VALUES (5, 'active', 0, 12, NOW() - INTERVAL 1 DAY, NOW() + INTERVAL 1 DAY)");
$db->query("INSERT INTO case_poolbuy_pool_tier (pool_id, min_qty, max_qty, price) VALUES (5, 1, 3, 20), (5, 4, NULL, 15)");
$stale = new Fiber(fn() => $first->addReservation(5, 51, 2, $plain));
$stale->start();
verifyResult($second->addReservation(5, 52, 2, $plain)['success'], 'Tier setup failed');
$stale->resume();
verifyResult($stale->getReturn()['error'] === 'quote_changed', 'Old tier silently committed');
verifyResult($second->addReservation(5, 51, 2, ['unit_price' => 15.0])['success'], 'Reviewed tier failed');

class InterruptedAudit extends StoreConnection {
	public function query(string $sql): mixed {
		if (str_starts_with($sql, 'INSERT INTO `case_poolbuy_pool_event`')) {
			throw new RuntimeException('Simulated audit interruption');
		}

		return parent::query($sql);
	}
}

$db->query("INSERT INTO case_poolbuy_promotion (promotion_id, redemptions_used, max_redemptions) VALUES (5, 0, 1)");
$interrupted = reservationModel(new InterruptedAudit(...$args));

try {
	$interrupted->addReservation(5, 53, 1, ['unit_price' => 15.0, 'promotion_id' => 5, 'discount_total' => 5.0]);

	throw new RuntimeException('Audit interruption was not reached');
} catch (RuntimeException $e) {
	verifyResult(str_contains($e->getMessage(), 'Simulated audit interruption'), 'Unexpected exception: ' . $e->getMessage());
}

verifyResult((int)$db->query("SELECT reserved_qty FROM case_poolbuy_pool WHERE pool_id = 5")->row['reserved_qty'] === 4, 'Stale quantity after rollback');
verifyResult((int)$db->query("SELECT redemptions_used FROM case_poolbuy_promotion WHERE promotion_id = 5")->row['redemptions_used'] === 0, 'Promotion counter survived rollback');
verifyResult(!$db->query("SELECT * FROM case_poolbuy_promotion_redemption WHERE promotion_id = 5")->num_rows, 'Redemption survived rollback');
verifyResult(!$db->query("SELECT * FROM case_poolbuy_reservation WHERE customer_id = 53")->num_rows, 'Reservation survived rollback');
echo "Batched availability, tier changes and late transaction rollback passed.\n";

$db->query("INSERT INTO case_order VALUES (901, 1)");
$db->query("UPDATE case_poolbuy_reservation SET status='converted', order_id=901 WHERE pool_id=2 AND customer_id=43");
$db->query("INSERT INTO case_poolbuy_payment SELECT 901, reservation_id, 'pending' FROM case_poolbuy_reservation WHERE order_id=901");
$db->query("UPDATE case_poolbuy_pool SET status='fulfilled' WHERE pool_id=2");
verifyResult($second->getHeldQuantities([10])[10] === 5, 'Pending invoice released inventory');
verifyResult($second->addReservation(3, 54, 1, $plain)['error'] === 'stock_changed', 'Unpaid order oversold stock');

foreach (['failed', 'refunded'] as $state) {
	$db->query("UPDATE case_poolbuy_payment SET status='" . $state . "' WHERE order_id=901");
	verifyResult($second->getHeldQuantities([10])[10] === 2, 'Unsuccessful payment held inventory');
}

$db->query("UPDATE case_poolbuy_payment SET status='paid' WHERE order_id=901");
verifyResult($second->getHeldQuantities([10])[10] === 5, 'Payment before order history left a stock gap');
foreach ([2, 5] as $status) {
	$db->query("UPDATE case_order SET order_status_id=" . $status . " WHERE order_id=901");
	verifyResult($second->getHeldQuantities([10])[10] === 2, 'Processed order counted twice');
}
echo "Pending, failed, refunded, processing and completed inventory checks passed.\n";
