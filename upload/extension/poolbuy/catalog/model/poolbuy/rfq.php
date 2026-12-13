<?php
namespace Opencart\Catalog\Model\Extension\Poolbuy\Poolbuy;

/**
 * Class Rfq
 *
 * Handles persistence, queries and attachments for buyer Requests For Quotations (RFQ).
 *
 * @package Opencart\Catalog\Model\Extension\Poolbuy\Poolbuy
 */
class Rfq extends \Opencart\System\Engine\Model {
	/**
	 * Add an RFQ
	 *
	 * @param array<string, mixed> $data
	 *
	 * @return int
	 */
	public function addRfq(array $data): int {
		// Generate reference e.g. PB-RFQ-2026-A1B2
		$year = date('Y');
		$random = strtoupper(bin2hex(random_bytes(3))); // 6 hex chars
		$reference = 'PB-RFQ-' . $year . '-' . $random;

		// Ensure reference uniqueness
		$check = $this->db->query("SELECT `rfq_id` FROM `" . DB_PREFIX . "poolbuy_rfq` WHERE `reference` = '" . $this->db->escape($reference) . "'");
		while ($check->num_rows > 0) {
			$random = strtoupper(bin2hex(random_bytes(3)));
			$reference = 'PB-RFQ-' . $year . '-' . $random;
			$check = $this->db->query("SELECT `rfq_id` FROM `" . DB_PREFIX . "poolbuy_rfq` WHERE `reference` = '" . $this->db->escape($reference) . "'");
		}

		$access_token = bin2hex(random_bytes(16));

		$this->db->query(
			"INSERT INTO `" . DB_PREFIX . "poolbuy_rfq` SET
				`reference` = '" . $this->db->escape($reference) . "',
				`customer_id` = '" . (int)($data['customer_id'] ?? 0) . "',
				`customer_name` = '" . $this->db->escape((string)($data['customer_name'] ?? '')) . "',
				`customer_email` = '" . $this->db->escape((string)($data['customer_email'] ?? '')) . "',
				`customer_telephone` = '" . $this->db->escape((string)($data['customer_telephone'] ?? '')) . "',
				`product_name` = '" . $this->db->escape((string)($data['product_name'] ?? '')) . "',
				`quantity` = '" . (float)($data['quantity'] ?? 1.0) . "',
				`unit_type` = '" . $this->db->escape((string)($data['unit_type'] ?? 'pcs')) . "',
				`destination_city` = '" . $this->db->escape((string)($data['destination_city'] ?? '')) . "',
				`pincode` = '" . $this->db->escape((string)($data['pincode'] ?? '')) . "',
				`notes` = " . (isset($data['notes']) ? "'" . $this->db->escape((string)$data['notes']) . "'" : "NULL") . ",
				`status` = 'Submitted',
				`access_token` = '" . $this->db->escape($access_token) . "',
				`ip` = '" . $this->db->escape((string)($data['ip'] ?? '')) . "',
				`date_added` = NOW(),
				`date_modified` = NOW()"
		);

		return (int)$this->db->getLastId();
	}

	/**
	 * Add Attachment
	 *
	 * @param int    $rfq_id
	 * @param string $original_name
	 * @param string $stored_name
	 * @param string $file_path
	 * @param int    $file_size
	 * @param string $mime_type
	 *
	 * @return int
	 */
	public function addAttachment(int $rfq_id, string $original_name, string $stored_name, string $file_path, int $file_size, string $mime_type): int {
		$this->db->query(
			"INSERT INTO `" . DB_PREFIX . "poolbuy_rfq_attachment` SET
				`rfq_id` = '" . (int)$rfq_id . "',
				`original_filename` = '" . $this->db->escape($original_name) . "',
				`stored_filename` = '" . $this->db->escape($stored_name) . "',
				`file_path` = '" . $this->db->escape($file_path) . "',
				`file_size` = '" . (int)$file_size . "',
				`mime_type` = '" . $this->db->escape($mime_type) . "',
				`date_added` = NOW()"
		);

		return (int)$this->db->getLastId();
	}

	/**
	 * Get RFQ by ID
	 *
	 * @param int $rfq_id
	 *
	 * @return array<string, mixed>|null
	 */
	public function getRfq(int $rfq_id): ?array {
		$query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_rfq` WHERE `rfq_id` = '" . (int)$rfq_id . "'");

		return $query->num_rows ? $query->row : null;
	}

	/**
	 * Get RFQ by Token
	 *
	 * @param string $token
	 *
	 * @return array<string, mixed>|null
	 */
	public function getRfqByToken(string $token): ?array {
		$query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_rfq` WHERE `access_token` = '" . $this->db->escape($token) . "'");

		return $query->num_rows ? $query->row : null;
	}

	/**
	 * Get RFQ by Reference
	 *
	 * @param string $reference
	 *
	 * @return array<string, mixed>|null
	 */
	public function getRfqByReference(string $reference): ?array {
		$query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_rfq` WHERE `reference` = '" . $this->db->escape($reference) . "'");

		return $query->num_rows ? $query->row : null;
	}

	/**
	 * Get RFQs by Customer ID
	 *
	 * @param int $customer_id
	 * @param int $start
	 * @param int $limit
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function getRfqsByCustomer(int $customer_id, int $start = 0, int $limit = 20): array {
		$start = max(0, $start);
		$limit = max(1, $limit);

		$query = $this->db->query(
			"SELECT * FROM `" . DB_PREFIX . "poolbuy_rfq`
			WHERE `customer_id` = '" . (int)$customer_id . "'
			ORDER BY `date_added` DESC
			LIMIT " . (int)$start . "," . (int)$limit
		);

		return $query->rows;
	}

	/**
	 * Get Total RFQs by Customer ID
	 *
	 * @param int $customer_id
	 *
	 * @return int
	 */
	public function getTotalRfqsByCustomer(int $customer_id): int {
		$query = $this->db->query("SELECT COUNT(*) AS `total` FROM `" . DB_PREFIX . "poolbuy_rfq` WHERE `customer_id` = '" . (int)$customer_id . "'");

		return (int)($query->row['total'] ?? 0);
	}

	/**
	 * Get Attachments for an RFQ
	 *
	 * @param int $rfq_id
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function getAttachments(int $rfq_id): array {
		$query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_rfq_attachment` WHERE `rfq_id` = '" . (int)$rfq_id . "' ORDER BY `attachment_id` ASC");

		return $query->rows;
	}

	/**
	 * Get Attachment by ID
	 *
	 * @param int $attachment_id
	 *
	 * @return array<string, mixed>|null
	 */
	public function getAttachment(int $attachment_id): ?array {
		$query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "poolbuy_rfq_attachment` WHERE `attachment_id` = '" . (int)$attachment_id . "'");

		return $query->num_rows ? $query->row : null;
	}

	/**
	 * Update Status
	 *
	 * @param int    $rfq_id
	 * @param string $status
	 *
	 * @return void
	 */
	public function updateStatus(int $rfq_id, string $status): void {
		$this->db->query(
			"UPDATE `" . DB_PREFIX . "poolbuy_rfq` SET
				`status` = '" . $this->db->escape($status) . "',
				`date_modified` = NOW()
			WHERE `rfq_id` = '" . (int)$rfq_id . "'"
		);
	}
}
