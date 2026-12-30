<?php
// Only for a fresh, isolated MariaDB fixture. No storefront configuration is loaded.
use Opencart\Catalog\Model\Extension\Poolbuy\Poolbuy\Reservation;
use Opencart\System\Engine\Registry;
use Opencart\System\Library\DB\MySQLi as StoreConnection;

require __DIR__ . '/../../upload/system/engine/registry.php';
require __DIR__ . '/../../upload/system/engine/model.php';
require __DIR__ . '/../../upload/system/library/db/mysqli.php';
require __DIR__ . '/../../upload/extension/poolbuy/catalog/model/poolbuy/reservation.php';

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
