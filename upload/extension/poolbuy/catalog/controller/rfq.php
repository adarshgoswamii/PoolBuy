<?php
namespace Opencart\Catalog\Controller\Extension\Poolbuy;

/**
 * Class Rfq
 *
 * Handles Request For Quotation (RFQ) submissions, buyer tracking,
 * detail views, and secure attachment downloads.
 *
 * @package Opencart\Catalog\Controller\Extension\Poolbuy
 */
class Rfq extends \Opencart\System\Engine\Controller {
	private const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx'];

	private const ALLOWED_MIME_TYPES = [
		'application/pdf',
		'image/jpeg',
		'image/pjpeg',
		'image/png',
		'image/x-png',
		'image/webp',
		'application/msword',
		'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		'application/vnd.ms-excel',
		'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
		'application/octet-stream' // fallback for some browsers on docx/xlsx
	];

	private const MAX_FILE_SIZE = 10485760; // 10 MB

	/**
	 * Submit RFQ via AJAX
	 *
	 * Route: index.php?route=extension/poolbuy/rfq.submit
	 *
	 * @return void
	 */
	public function submit(): void {
		$this->response->addHeader('Content-Type: application/json');

		$json = [];

		if ($this->request->server['REQUEST_METHOD'] !== 'POST') {
			$json['error'] = 'Invalid request method. POST required.';
			$this->response->setOutput(json_encode($json));

			return;
		}

		$errors = [];

		// 1. Product / Material Name Validation
		$product_name = trim((string)($this->request->post['product_name'] ?? ''));
		if ($product_name === '' || mb_strlen($product_name) < 2) {
			$errors['product_name'] = 'Please enter a valid product or material name (at least 2 characters).';
		} elseif (mb_strlen($product_name) > 255) {
			$errors['product_name'] = 'Product name cannot exceed 255 characters.';
		}

		// 2. Quantity Validation
		$quantity_raw = $this->request->post['quantity'] ?? '';
		if ($quantity_raw === '' || !is_numeric($quantity_raw)) {
			$errors['quantity'] = 'Please enter a valid positive numeric quantity.';
		} else {
			$quantity = (float)$quantity_raw;
			if ($quantity <= 0) {
				$errors['quantity'] = 'Quantity must be greater than zero.';
			}
		}

		// 3. Unit Type Validation
		$allowed_units = ['pcs', 'boxes', 'meters', 'kg', 'consignments', 'sets'];
		$unit_type = strtolower(trim((string)($this->request->post['unit_type'] ?? 'pcs')));
		if (!in_array($unit_type, $allowed_units, true)) {
			$unit_type = 'pcs';
		}

		// 4. Destination City / Pincode
		$destination_city = trim((string)($this->request->post['destination_city'] ?? ''));
		$pincode = trim((string)($this->request->post['pincode'] ?? ''));

		if ($pincode !== '' && !preg_match('/^[1-9][0-9]{5}$/', $pincode)) {
			$errors['pincode'] = 'Please enter a valid 6-digit Indian pincode.';
		}

		// 5. Contact Details Validation
		$is_logged = $this->customer->isLogged();
		$customer_id = $is_logged ? (int)$this->customer->getId() : 0;

		if ($is_logged) {
			$customer_name = trim($this->customer->getFirstName() . ' ' . $this->customer->getLastName());
			if ($customer_name === '') {
				$customer_name = 'Valued Buyer';
			}
			$customer_email = $this->customer->getEmail();
			$customer_telephone = $this->customer->getTelephone();

			// Buyer can optionally provide an alternate phone
			$post_phone = trim((string)($this->request->post['customer_telephone'] ?? ''));
			if ($post_phone !== '') {
				if (preg_match('/^[6-9]\d{9}$/', $post_phone)) {
					$customer_telephone = $post_phone;
				} else {
					$errors['customer_telephone'] = 'Please enter a valid 10-digit Indian phone number.';
				}
			}
		} else {
			// Guest validation
			$customer_name = trim((string)($this->request->post['customer_name'] ?? ''));
			if ($customer_name === '' || mb_strlen($customer_name) < 2) {
				$errors['customer_name'] = 'Please enter your full name (at least 2 characters).';
			}

			$customer_email = trim((string)($this->request->post['customer_email'] ?? ''));
			if ($customer_email === '' || !filter_var($customer_email, FILTER_VALIDATE_EMAIL)) {
				$errors['customer_email'] = 'Please enter a valid email address.';
			}

			$customer_telephone = trim((string)($this->request->post['customer_telephone'] ?? ''));
			if (!preg_match('/^[6-9]\d{9}$/', $customer_telephone)) {
				$errors['customer_telephone'] = 'Please enter a valid 10-digit Indian mobile number.';
			}
		}

		// Notes
		$notes = trim((string)($this->request->post['notes'] ?? ''));
		if (mb_strlen($notes) > 2000) {
			$notes = mb_substr($notes, 0, 2000);
		}

		// 6. Attachment Validation (Optional)
		$file = !empty($_FILES['attachment']) ? $_FILES['attachment'] : ($this->request->files['attachment'] ?? null);

		$has_attachment = is_array($file)
			&& isset($file['error'])
			&& ((int)$file['error'] === UPLOAD_ERR_OK)
			&& !empty($file['name']);

		$attachment_file = null;
		if ($has_attachment) {
			$orig_name = basename($file['name']);
			$file_ext = strtolower(pathinfo($orig_name, PATHINFO_EXTENSION));
			$file_size = (int)$file['size'];
			$file_tmp = $file['tmp_name'];

			if (!in_array($file_ext, self::ALLOWED_EXTENSIONS, true)) {
				$errors['attachment'] = 'Invalid file type. Allowed formats: PDF, JPG, PNG, WEBP, DOC, DOCX, XLS, XLSX.';
			} elseif ($file_size > self::MAX_FILE_SIZE) {
				$errors['attachment'] = 'File size exceeds maximum allowed limit of 10 MB.';
			} elseif (!is_uploaded_file($file_tmp)) {
				$errors['attachment'] = 'Failed to verify uploaded file security.';
			} else {
				$mime_type = mime_content_type($file_tmp) ?: $file['type'];
				if (!in_array($mime_type, self::ALLOWED_MIME_TYPES, true)) {
					$errors['attachment'] = 'Unsupported file format detected (' . htmlspecialchars($mime_type, ENT_QUOTES, 'UTF-8') . ').';
				} else {
					$attachment_file = [
						'original_name' => $orig_name,
						'tmp_name'      => $file_tmp,
						'size'          => $file_size,
						'mime_type'     => $mime_type,
						'ext'           => $file_ext
					];
				}
			}
		}

		// Return errors if any
		if (!empty($errors)) {
			$json['error'] = 'Please correct the highlighted fields.';
			$json['errors'] = $errors;
			$this->response->setOutput(json_encode($json));

			return;
		}

		// 7. Persist RFQ in Database
		$this->load->model('extension/poolbuy/poolbuy/rfq');

		$rfq_data = [
			'customer_id'        => $customer_id,
			'customer_name'      => $customer_name,
			'customer_email'     => $customer_email,
			'customer_telephone' => $customer_telephone,
			'product_name'       => $product_name,
			'quantity'           => (float)$this->request->post['quantity'],
			'unit_type'          => $unit_type,
			'destination_city'   => $destination_city,
			'pincode'            => $pincode,
			'notes'              => $notes ?: null,
			'ip'                 => $this->request->server['REMOTE_ADDR'] ?? ''
		];

		$rfq_id = $this->model_extension_poolbuy_poolbuy_rfq->addRfq($rfq_data);
		$rfq = $this->model_extension_poolbuy_poolbuy_rfq->getRfq($rfq_id);

		// 8. Move Attachment to Secure Protected Storage
		if ($attachment_file && $rfq) {
			$upload_dir = DIR_STORAGE . 'upload/';
			if (!is_dir($upload_dir)) {
				@mkdir($upload_dir, 0755, true);
			}

			$safe_stored_name = 'rfq_' . $rfq_id . '_' . bin2hex(random_bytes(8)) . '.' . $attachment_file['ext'];
			$target_path = $upload_dir . $safe_stored_name;

			if (move_uploaded_file($attachment_file['tmp_name'], $target_path)) {
				$this->model_extension_poolbuy_poolbuy_rfq->addAttachment(
					$rfq_id,
					$attachment_file['original_name'],
					$safe_stored_name,
					$target_path,
					$attachment_file['size'],
					$attachment_file['mime_type']
				);
			}
		}

		$language = (string)$this->config->get('config_language');
		$tracking_url = str_replace('&amp;', '&', (string)$this->url->link('extension/poolbuy/rfq.info', 'rfq_id=' . $rfq_id . '&token=' . $rfq['access_token'] . '&language=' . $language));

		$unit_label = ucfirst($unit_type);
		$quantity_formatted = number_format((float)$rfq_data['quantity'], ($rfq_data['quantity'] == (int)$rfq_data['quantity']) ? 0 : 2);

		$json['success'] = true;
		$json['rfq_id'] = $rfq_id;
		$json['reference'] = $rfq['reference'];
		$json['product_name'] = $product_name;
		$json['quantity'] = $quantity_formatted;
		$json['unit_type'] = $unit_label;
		$json['access_token'] = $rfq['access_token'];
		$json['tracking_url'] = $tracking_url;
		$json['message'] = 'Your wholesale requirement ' . $rfq['reference'] . ' has been submitted successfully.';

		$this->response->setOutput(json_encode($json));
	}

	/**
	 * Buyer RFQ Dashboard / Listing
	 *
	 * Route: index.php?route=extension/poolbuy/rfq
	 *
	 * @return void
	 */
	public function index(): void {
		$this->load->language('account/account');
		$language = (string)$this->config->get('config_language');

		$this->document->setTitle('My Wholesale Quotation Requests (RFQ) - PoolBuy');

		$this->load->model('extension/poolbuy/poolbuy/rfq');

		$data['breadcrumbs'] = [
			['text' => 'Home', 'href' => $this->url->link('common/home', 'language=' . $language)],
			['text' => 'Account', 'href' => $this->url->link('account/account', 'language=' . $language)],
			['text' => 'My RFQs', 'href' => $this->url->link('extension/poolbuy/rfq', 'language=' . $language)]
		];

		$is_logged = $this->customer->isLogged();
		$data['is_logged'] = $is_logged;

		if (!$is_logged) {
			$data['login_url'] = $this->url->link('account/login', 'language=' . $language);
			$data['rfqs'] = [];
			$data['total_rfqs'] = 0;
		} else {
			$customer_id = (int)$this->customer->getId();
			$page = isset($this->request->get['page']) ? (int)$this->request->get['page'] : 1;
			$limit = 15;
			$start = ($page - 1) * $limit;

			$total_rfqs = $this->model_extension_poolbuy_poolbuy_rfq->getTotalRfqsByCustomer($customer_id);
			$rows = $this->model_extension_poolbuy_poolbuy_rfq->getRfqsByCustomer($customer_id, $start, $limit);

			$rfqs = [];
			foreach ($rows as $row) {
				$qty = (float)$row['quantity'];
				$qty_text = number_format($qty, ($qty == (int)$qty) ? 0 : 2) . ' ' . ucfirst($row['unit_type']);

				$rfqs[] = [
					'rfq_id'           => (int)$row['rfq_id'],
					'reference'        => $row['reference'],
					'product_name'     => $row['product_name'],
					'quantity_text'    => $qty_text,
					'destination_city' => $row['destination_city'] ?: ($row['pincode'] ?: 'Pan-India'),
					'status'           => $row['status'],
					'date_added'       => date('d M Y, h:i A', strtotime($row['date_added'])),
					'view_href'        => $this->url->link('extension/poolbuy/rfq.info', 'rfq_id=' . $row['rfq_id'] . '&token=' . $row['access_token'] . '&language=' . $language)
				];
			}

			$data['rfqs'] = $rfqs;
			$data['total_rfqs'] = $total_rfqs;
		}

		$data['new_rfq_url'] = $this->url->link('common/home', 'language=' . $language) . '#pb-rfq-card';
		$data['my_pools_url'] = $this->url->link('extension/poolbuy/account', 'language=' . $language);
		$data['marketplace_url'] = $this->url->link('extension/poolbuy/pool', 'language=' . $language);

		$data['header'] = $this->load->controller('common/header');
		$data['footer'] = $this->load->controller('common/footer');

		$this->response->setOutput($this->load->view('extension/poolbuy/poolbuy/rfq_list', $data));
	}

	/**
	 * RFQ Detail View
	 *
	 * Route: index.php?route=extension/poolbuy/rfq.info&rfq_id=X&token=Y
	 *
	 * @return void
	 */
	public function info(): void {
		$rfq_id = isset($this->request->get['rfq_id']) ? (int)$this->request->get['rfq_id'] : (isset($this->request->get['amp;rfq_id']) ? (int)$this->request->get['amp;rfq_id'] : 0);
		$token = isset($this->request->get['token']) ? trim((string)$this->request->get['token']) : (isset($this->request->get['amp;token']) ? trim((string)$this->request->get['amp;token']) : '');
		$language = (string)$this->config->get('config_language');

		$this->load->model('extension/poolbuy/poolbuy/rfq');

		$rfq = $this->model_extension_poolbuy_poolbuy_rfq->getRfq($rfq_id);

		if (!$rfq) {
			$this->response->redirect($this->url->link('extension/poolbuy/rfq', 'language=' . $language));

			return;
		}

		// Security Authorization:
		// Either customer is logged in and owns the RFQ, OR valid access_token is provided.
		$is_owner = false;
		if ($this->customer->isLogged() && (int)$this->customer->getId() === (int)$rfq['customer_id']) {
			$is_owner = true;
		} elseif ($token !== '' && hash_equals($rfq['access_token'], $token)) {
			$is_owner = true;
		}

		if (!$is_owner) {
			$this->response->redirect($this->url->link('account/login', 'language=' . $language));

			return;
		}

		$this->document->setTitle('RFQ Details - ' . $rfq['reference'] . ' - PoolBuy');

		$data['breadcrumbs'] = [
			['text' => 'Home', 'href' => $this->url->link('common/home', 'language=' . $language)],
			['text' => 'Account', 'href' => $this->url->link('account/account', 'language=' . $language)],
			['text' => 'My RFQs', 'href' => $this->url->link('extension/poolbuy/rfq', 'language=' . $language)],
			['text' => $rfq['reference'], 'href' => '']
		];

		$qty = (float)$rfq['quantity'];
		$qty_text = number_format($qty, ($qty == (int)$qty) ? 0 : 2) . ' ' . ucfirst($rfq['unit_type']);

		$data['rfq'] = [
			'rfq_id'             => $rfq['rfq_id'],
			'reference'          => $rfq['reference'],
			'product_name'       => $rfq['product_name'],
			'quantity_text'      => $qty_text,
			'unit_type'          => ucfirst($rfq['unit_type']),
			'destination_city'   => $rfq['destination_city'] ?: 'Not Specified',
			'pincode'            => $rfq['pincode'] ?: 'N/A',
			'notes'              => $rfq['notes'],
			'status'             => $rfq['status'],
			'customer_name'      => $rfq['customer_name'],
			'customer_email'     => $rfq['customer_email'],
			'customer_telephone' => $rfq['customer_telephone'],
			'date_added'         => date('d M Y, h:i A', strtotime($rfq['date_added']))
		];

		// Attachments
		$attachments = [];
		$raw_attachments = $this->model_extension_poolbuy_poolbuy_rfq->getAttachments($rfq_id);
		foreach ($raw_attachments as $att) {
			$attachments[] = [
				'attachment_id'     => $att['attachment_id'],
				'original_filename' => $att['original_filename'],
				'file_size_kb'      => round($att['file_size'] / 1024, 1),
				'download_url'      => str_replace('&amp;', '&', (string)$this->url->link('extension/poolbuy/rfq.download', 'attachment_id=' . $att['attachment_id'] . '&token=' . $rfq['access_token'] . '&language=' . $language))
			];
		}
		$data['attachments'] = $attachments;

		$data['back_url'] = $this->url->link('extension/poolbuy/rfq', 'language=' . $language);
		$data['marketplace_url'] = $this->url->link('extension/poolbuy/pool', 'language=' . $language);

		$data['header'] = $this->load->controller('common/header');
		$data['footer'] = $this->load->controller('common/footer');

		$this->response->setOutput($this->load->view('extension/poolbuy/poolbuy/rfq_info', $data));
	}

	/**
	 * Secure Attachment Download
	 *
	 * Route: index.php?route=extension/poolbuy/rfq.download&attachment_id=X&token=Y
	 *
	 * @return void
	 */
	public function download(): void {
		$attachment_id = isset($this->request->get['attachment_id']) ? (int)$this->request->get['attachment_id'] : (isset($this->request->get['amp;attachment_id']) ? (int)$this->request->get['amp;attachment_id'] : 0);
		$token = isset($this->request->get['token']) ? trim((string)$this->request->get['token']) : (isset($this->request->get['amp;token']) ? trim((string)$this->request->get['amp;token']) : '');

		$this->load->model('extension/poolbuy/poolbuy/rfq');

		$attachment = $this->model_extension_poolbuy_poolbuy_rfq->getAttachment($attachment_id);
		if (!$attachment) {
			$this->response->addHeader($this->request->server['SERVER_PROTOCOL'] . ' 404 Not Found');
			echo 'File not found.';

			return;
		}

		$rfq = $this->model_extension_poolbuy_poolbuy_rfq->getRfq((int)$attachment['rfq_id']);
		if (!$rfq) {
			$this->response->addHeader($this->request->server['SERVER_PROTOCOL'] . ' 404 Not Found');
			echo 'RFQ not found.';

			return;
		}

		// Security Authorization:
		$is_owner = false;
		if ($this->customer->isLogged() && (int)$this->customer->getId() === (int)$rfq['customer_id']) {
			$is_owner = true;
		} elseif ($token !== '' && hash_equals($rfq['access_token'], $token)) {
			$is_owner = true;
		}

		if (!$is_owner) {
			$this->response->addHeader($this->request->server['SERVER_PROTOCOL'] . ' 403 Forbidden');
			echo 'Access denied.';

			return;
		}

		$file_path = $attachment['file_path'];
		if (!file_exists($file_path)) {
			$this->response->addHeader($this->request->server['SERVER_PROTOCOL'] . ' 404 Not Found');
			echo 'Attachment file does not exist on server storage.';

			return;
		}

		// Stream file securely with safe headers
		$safe_filename = preg_replace('/[^a-zA-Z0-9_\.-]/', '_', $attachment['original_filename']);

		header('Pragma: public');
		header('Expires: 0');
		header('Cache-Control: must-revalidate, post-check=0, pre-check=0');
		header('Content-Type: ' . ($attachment['mime_type'] ?: 'application/octet-stream'));
		header('Content-Disposition: attachment; filename="' . $safe_filename . '"');
		header('Content-Length: ' . filesize($file_path));
		header('Content-Transfer-Encoding: binary');

		readfile($file_path);
		exit();
	}
}
