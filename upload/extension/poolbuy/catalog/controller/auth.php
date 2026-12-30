<?php
namespace Opencart\Catalog\Controller\Extension\Poolbuy;

require_once(DIR_EXTENSION . 'poolbuy/system/library/auth_validator.php');
require_once(DIR_EXTENSION . 'poolbuy/system/library/pricing_service.php');

use Opencart\System\Library\Extension\Poolbuy\AuthValidator;
use Opencart\System\Library\Extension\Poolbuy\PricingService;

/**
 * Class Auth
 *
 * Dedicated controller for PoolBuy split-screen authentication:
 * - Rate-limited duplicate email checking
 * - Indian postal pincode auto-fill lookup via India Post API
 * - Cached live pool card and real platform stats
 * - Multi-step corporate registration with address book persistence
 *
 * @package Opencart\Catalog\Controller\Extension\Poolbuy
 */
class Auth extends \Opencart\System\Engine\Controller {
	/**
	 * Rate-limited duplicate email check
	 * Endpoint: index.php?route=extension/poolbuy/auth.checkEmail
	 */
	public function checkEmail(): void {
		$json = [];

		$email = trim((string)($this->request->post['email'] ?? ($this->request->get['email'] ?? '')));

		if (!$this->checkRateLimit('email_check', 30, 60)) {
			$json['available'] = false;
			$json['error'] = 'Too many requests. Please wait a moment.';
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
			$json['available'] = false;
			$json['error'] = 'Invalid email address';
		} else {
			$this->load->model('account/customer');
			$total = (int)$this->model_account_customer->getTotalCustomersByEmail($email);
			$json['available'] = ($total === 0);
		}

		$this->response->addHeader('Content-Type: application/json');
		$this->response->setOutput(json_encode($json));
	}

	/**
	 * Indian postal pincode lookup with city/state auto-fill
	 * Endpoint: index.php?route=extension/poolbuy/auth.pincode
	 */
	public function pincode(): void {
		$json = ['success' => false];

		$pincode = trim((string)($this->request->get['pincode'] ?? ($this->request->post['pincode'] ?? '')));

		$val = AuthValidator::validatePincode($pincode);
		if (!$val['valid']) {
			$json['error'] = $val['error'];
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		if (!$this->checkRateLimit('pincode_' . oc_get_ip(), 30, 60)) {
			$json['error'] = 'Rate limit exceeded';
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		// Fetch from India Post API with 2.5s strict timeout
		$apiUrl = 'https://api.postalpincode.in/pincode/' . urlencode($val['pincode']);
		$ctx = stream_context_create([
			'http' => [
				'timeout'       => 2.5,
				'ignore_errors' => true,
				'header'        => "User-Agent: PoolBuy-B2B-Marketplace/1.0\r\n"
			]
		]);

		$response = @file_get_contents($apiUrl, false, $ctx);
		if ($response !== false) {
			$data = json_decode($response, true);
			if (!empty($data[0]['Status']) && $data[0]['Status'] === 'Success' && !empty($data[0]['PostOffice'][0])) {
				$po = $data[0]['PostOffice'][0];
				$city = trim($po['District'] ?? ($po['Block'] ?? ''));
				$state = trim($po['State'] ?? '');

				// Find matching zone in India (country_id = 99)
				$zone_id = 0;
				if (!empty($state)) {
					$zoneQuery = $this->db->query("SELECT z.zone_id, zd.name FROM `" . DB_PREFIX . "zone` z JOIN `" . DB_PREFIX . "zone_description` zd ON z.zone_id = zd.zone_id WHERE z.country_id = 99 AND (LOWER(zd.name) = LOWER('" . $this->db->escape($state) . "') OR LOWER(z.code) = LOWER('" . $this->db->escape($state) . "')) LIMIT 1");
					if ($zoneQuery->num_rows) {
						$zone_id = (int)$zoneQuery->row['zone_id'];
					}
				}

				$json = [
					'success' => true,
					'city'    => $city,
					'state'   => $state,
					'zone_id' => $zone_id
				];
			}
		}

		$this->response->addHeader('Content-Type: application/json');
		$this->response->setOutput(json_encode($json));
	}

	/**
	 * Returns live pool card data, cached for 10 minutes
	 *
	 * @return array<string, mixed>|null
	 */
	public function getLivePoolData(): ?array {
		$cacheKey = 'poolbuy.auth.live_pool_v2';
		$cached = $this->cache->get($cacheKey);

		if (!empty($cached) && is_array($cached)) {
			return !empty($cached['has_pool']) ? $cached['pool'] : null;
		}

		// Query active pool 40-90% filled closing soonest
		$sql = "SELECT p.*, (p.reserved_qty / p.moq_target) AS fill_ratio
                FROM `" . DB_PREFIX . "poolbuy_pool` p
                WHERE p.status = 'active'
                  AND p.date_end > NOW()
                  AND p.moq_target > 0
                  AND (p.reserved_qty / p.moq_target) >= 0.40
                  AND (p.reserved_qty / p.moq_target) <= 0.90
                ORDER BY p.date_end ASC
                LIMIT 1";

		$query = $this->db->query($sql);

		if (!$query->num_rows) {
			$this->cache->set($cacheKey, ['has_pool' => false], 600);

			return null;
		}

		$row = $query->row;
		$productId = (int)$row['product_id'];

		// Load product details
		$this->load->model('catalog/product');
		$this->load->model('tool/image');
		$product = $this->model_catalog_product->getProduct($productId);

		if (!$product) {
			$this->cache->set($cacheKey, ['has_pool' => false], 600);

			return null;
		}

		// Thumbnail image
		$image = !empty($product['image']) && is_file(DIR_IMAGE . html_entity_decode($product['image'], ENT_QUOTES, 'UTF-8'))
			? $this->model_tool_image->resize(html_entity_decode($product['image'], ENT_QUOTES, 'UTF-8'), 90, 90)
			: $this->model_tool_image->resize('no_image.png', 90, 90);

		// Price calculations using PricingService
		$this->load->model('extension/poolbuy/poolbuy/pool');
		$poolTiers = $this->model_extension_poolbuy_poolbuy_pool->getTiers((int)$row['pool_id']);
		$basePrice = (float)$product['price'];
		$moq = (int)$product['minimum'] > 0 ? (int)$product['minimum'] : 1;
		$unitLabel = !empty($row['unit_label']) ? $row['unit_label'] : 'Units';

		$validatedTiers = PricingService::validateAndFilterTiers($poolTiers, $basePrice, $moq, $productId, $unitLabel);
		$tiers = !empty($validatedTiers) ? $validatedTiers : PricingService::normaliseTiers($poolTiers, $basePrice, $moq, $unitLabel);

		$reserved = (int)$row['reserved_qty'];
		$target = (int)$row['moq_target'];
		$fillPct = $target > 0 ? min(100, round(($reserved / $target) * 100)) : 0;

		$currentRate = PricingService::currentUnitPrice($tiers, $reserved, $basePrice);
		$currentRateFormatted = PricingService::formatMoney($currentRate);

		$nextTier = PricingService::nextTier($tiers, $reserved, $currentRate);
		$nextTierMessage = '';
		if ($nextTier) {
			$nextTierMessage = sprintf('%d more %s to unlock %s/unit', $nextTier['units_needed'], $unitLabel, $nextTier['unlock_price_formatted']);
		}

		// Time left calculation
		$endTime = strtotime($row['date_end']);
		$now = time();
		$diff = max(0, $endTime - $now);
		$days = (int)floor($diff / 86400);
		$hours = (int)floor(($diff % 86400) / 3600);

		if ($days > 0) {
			$timeLeft = $days . 'd ' . $hours . 'h left';
		} else {
			$timeLeft = $hours . ' hours left';
		}

		$joinUrl = $this->url->link('extension/poolbuy/join', 'language=' . $this->config->get('config_language') . '&pool_id=' . (int)$row['pool_id']);

		$poolData = [
			'pool_id'                => (int)$row['pool_id'],
			'product_id'             => $productId,
			'name'                   => $product['name'],
			'image'                  => $image,
			'reserved_qty'           => $reserved,
			'moq_target'             => $target,
			'fill_pct'               => $fillPct,
			'unit_label'             => $unitLabel,
			'current_rate_formatted' => $currentRateFormatted,
			'next_tier_message'      => $nextTierMessage,
			'time_left'              => $timeLeft,
			'join_url'               => $joinUrl
		];

		$this->cache->set($cacheKey, ['has_pool' => true, 'pool' => $poolData], 600);

		return $poolData;
	}

	/**
	 * Returns platform stats (only numbers >= 10 are qualified)
	 *
	 * @return array<string, int>
	 */
	public function getLiveStats(): array {
		$stats = [];

		// 1. Open pools
		$poolQuery = $this->db->query("SELECT COUNT(*) AS total FROM `" . DB_PREFIX . "poolbuy_pool` WHERE status = 'active' AND date_end > NOW()");
		$poolCount = (int)($poolQuery->row['total'] ?? 0);
		if ($poolCount >= 10) {
			$stats['pools'] = $poolCount;
		}

		// 2. Active manufacturers
		$supplierQuery = $this->db->query("SELECT COUNT(*) AS total FROM `" . DB_PREFIX . "customer` WHERE customer_group_id = 3 AND status = 1");
		$supplierCount = (int)($supplierQuery->row['total'] ?? 0);
		if ($supplierCount >= 10) {
			$stats['suppliers'] = $supplierCount;
		}

		// 3. Top B2B categories
		$catQuery = $this->db->query("SELECT COUNT(*) AS total FROM `" . DB_PREFIX . "category` WHERE status = 1");
		$catCount = (int)($catQuery->row['total'] ?? 0);
		if ($catCount >= 10) {
			$stats['categories'] = $catCount;
		}

		return $stats;
	}

	/**
	 * Multi-step B2B registration endpoint
	 * Endpoint: index.php?route=extension/poolbuy/auth.register
	 */
	public function register(): void {
		$this->load->language('extension/poolbuy/auth');
		$this->load->language('account/register');

		$json = ['error' => []];

		$token = $this->request->post['pb_register_token'] ?? null;
		$expected = $this->session->data['pb_register_token'] ?? '';
		if (($this->request->server['REQUEST_METHOD'] ?? '') !== 'POST'
			|| !is_string($token) || $expected === '' || !hash_equals($expected, $token)) {
			$json['error']['general'] = 'Invalid or expired registration session. Reload the page and try again.';
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}
		if (!$this->checkRateLimit('registration', 10, 300)) {
			$json['error']['general'] = 'Too many registration attempts. Please try again later.';
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		// 1. Honeypot check (anti-bot)
		if (!empty($this->request->post['pb_auth_website'])) {
			$json['error']['general'] = 'Automated submission rejected.';
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		// 2. Step 1: Customer Group & Personal Contact
		$rawGroup = (int)($this->request->post['customer_group_id'] ?? 1);
		// Valid group: 1 (Corporate Buyer) or 3 (Manufacturer)
		$customerGroupId = in_array($rawGroup, [1, 3], true) ? $rawGroup : 1;

		$firstname = trim((string)($this->request->post['firstname'] ?? ''));
		$lastname = trim((string)($this->request->post['lastname'] ?? ''));
		$email = trim((string)($this->request->post['email'] ?? ''));
		$telephone = trim((string)($this->request->post['telephone'] ?? ''));

		if ($firstname === '' || strlen($firstname) > 32) {
			$json['error']['firstname'] = $this->language->get('error_firstname');
		}

		if ($lastname === '' || strlen($lastname) > 32) {
			$json['error']['lastname'] = $this->language->get('error_lastname');
		}

		if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
			$json['error']['email'] = $this->language->get('error_email');
		} else {
			$this->load->model('account/customer');
			if ($this->model_account_customer->getTotalCustomersByEmail($email)) {
				$json['error']['email'] = $this->language->get('error_email_exists');
			}
		}

		$mobVal = AuthValidator::validateMobile($telephone);
		if (!$mobVal['valid']) {
			$json['error']['telephone'] = $this->language->get('error_mobile');
		} else {
			$telephone = $mobVal['mobile'];
		}

		// 3. Step 2: Business Information (Custom Fields 29, 30, 31, 32)
		$customFields = (array)($this->request->post['custom_field'] ?? []);

		$company = trim((string)($customFields[29] ?? ''));
		$businessType = trim((string)($customFields[30] ?? ''));
		$gstin = strtoupper(trim((string)($customFields[31] ?? '')));
		$pan = strtoupper(trim((string)($customFields[32] ?? '')));

		if (empty($company) || ($customerGroupId === 3 && !oc_validate_length($company, 3, 128))) {
			$json['error']['custom_field_29'] = $this->language->get('error_company');
		}

		if (empty($businessType)) {
			$json['error']['custom_field_30'] = $this->language->get('error_business_type');
		}

		// GSTIN is mandatory for Manufacturers (group 3), optional for Buyers (group 1)
		if ($customerGroupId === 3 && empty($gstin)) {
			$json['error']['custom_field_31'] = $this->language->get('error_gstin_required');
		} elseif (!empty($gstin)) {
			$gstVal = AuthValidator::validateGstin($gstin);
			if (!$gstVal['valid']) {
				$json['error']['custom_field_31'] = $this->language->get('error_gstin_format');
			} else {
				$gstin = $gstVal['gstin'];
			}
		}

		// Optional PAN validation
		if (!empty($pan) && !preg_match('/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/', $pan)) {
			$json['error']['custom_field_32'] = 'Invalid PAN format (expected 5 letters + 4 digits + 1 letter)';
		}

		// 4. Step 3: Delivery Address
		$address1 = trim((string)($this->request->post['address_1'] ?? ''));
		$address2 = trim((string)($this->request->post['address_2'] ?? ''));
		$postcode = trim((string)($this->request->post['postcode'] ?? ''));
		$city = trim((string)($this->request->post['city'] ?? ''));
		$zoneId = (int)($this->request->post['zone_id'] ?? 0);

		if (strlen($address1) < 3) {
			$json['error']['address_1'] = $this->language->get('error_address_1');
		}

		$pinVal = AuthValidator::validatePincode($postcode);
		if (!$pinVal['valid']) {
			$json['error']['postcode'] = $this->language->get('error_postcode');
		}

		if (strlen($city) < 2) {
			$json['error']['city'] = $this->language->get('error_city');
		}

		if ($zoneId <= 0) {
			$json['error']['zone_id'] = $this->language->get('error_zone');
		}

		// 5. Step 4: Security & Agreements
		$password = (string)($this->request->post['password'] ?? '');
		$confirmPassword = (string)($this->request->post['confirm_password'] ?? '');
		$agree = !empty($this->request->post['agree']);
		$newsletter = !empty($this->request->post['newsletter']) ? 1 : 0;

		if (strlen($password) < 8) {
			$json['error']['password'] = $this->language->get('error_password_length');
		} elseif (!preg_match('/[A-Z]/', $password) || !preg_match('/[a-z]/', $password) || !preg_match('/[0-9]/', $password)) {
			$json['error']['password'] = $this->language->get('error_password_strength');
		}

		if ($password !== $confirmPassword) {
			$json['error']['confirm_password'] = $this->language->get('error_password_match');
		}

		if (!$agree) {
			$json['error']['agree'] = $this->language->get('error_agree');
		}

		// If validation errors exist, halt and return them
		if (!empty($json['error'])) {
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		if ($customerGroupId === 3 && (!$this->config->get('module_poolbuy_status')
			|| !in_array(3, (array)$this->config->get('config_customer_group_display'))
			|| !oc_validate_length($city, 2, 128))) {
			$json['error']['general'] = 'Check the city or contact the store about manufacturer registration.';
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		// Build customer payload for OpenCart's native model
		$customerData = [
			'customer_group_id' => $customerGroupId,
			'firstname'         => $firstname,
			'lastname'          => $lastname,
			'email'             => $email,
			'telephone'         => $telephone,
			'custom_field'      => [
				29 => $company,
				30 => $businessType,
				31 => $gstin,
				32 => $pan
			],
			'password'   => $password,
			'newsletter' => $newsletter,
			'status'     => 1
		];

		$this->db->query('START TRANSACTION');

		try {
			// Call OpenCart's native model (triggers native events, emails & approvals)
			$this->load->model('account/customer');
			$customerId = $this->model_account_customer->addCustomer($customerData);

			// Save delivery address to OpenCart's native address book
			$this->load->model('account/address');
			$this->model_account_address->addAddress($customerId, [
				'firstname'    => $firstname,
				'lastname'     => $lastname,
				'company'      => $company,
				'address_1'    => $address1,
				'address_2'    => $address2,
				'postcode'     => $postcode,
				'city'         => $city,
				'zone_id'      => $zoneId,
				'country_id'   => 99, // India
				'custom_field' => [],
				'default'      => 1
			]);

			if ($customerGroupId === 3) {
				$this->load->model('extension/poolbuy/poolbuy/seller');
				$this->model_extension_poolbuy_poolbuy_seller->addSeller($customerId, [
					'name' => $company, 'gst_number' => $gstin, 'location' => $city
				]);
			}
			$this->db->query('COMMIT');
		} catch (\Throwable $error) {
			$this->db->query('ROLLBACK');
			$json['error']['general'] = 'Registration could not be saved. Please retry.';
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		// Check if customer group requires admin approval
		$this->load->model('account/customer_group');
		$groupInfo = $this->model_account_customer_group->getCustomerGroup($customerGroupId);

		if (!empty($groupInfo['approval'])) {
			$json['approval_pending'] = true;
			if ($customerGroupId === 3) {
				$this->session->data['pb_application'] = ['id' => $customerId, 'expires' => time() + 1800];
				$json['application'] = true;
			}
			$json['message'] = $this->language->get('text_approval_desc');
			$this->response->addHeader('Content-Type: application/json');
			$this->response->setOutput(json_encode($json));

			return;
		}

		// Auto-login newly registered customer
		$this->customer->login($email, $password);
		$this->session->data['customer'] = [
			'customer_id'       => $customerId,
			'customer_group_id' => $customerGroupId,
			'firstname'         => $firstname,
			'lastname'          => $lastname,
			'email'             => $email,
			'telephone'         => $telephone,
			'custom_field'      => $customerData['custom_field'] ?? []
		];
		$this->model_account_customer->addLogin($this->customer->getId(), oc_get_ip());
		$this->session->data['customer_token'] = oc_token(26);

		// Safe redirect resolution
		$rawRedirect = trim((string)($this->request->post['redirect'] ?? ($this->request->get['redirect'] ?? '')));
		$baseUrl = $this->config->get('config_url') ?: 'http://localhost/';

		if (!empty($rawRedirect) && AuthValidator::isSafeRedirect($rawRedirect, $baseUrl)) {
			// Check if full URL or relative
			if (str_starts_with($rawRedirect, 'http://') || str_starts_with($rawRedirect, 'https://')) {
				$target = $rawRedirect;
			} else {
				$target = rtrim($baseUrl, '/') . '/' . ltrim($rawRedirect, '/');
			}
			$separator = (strpos($target, '?') !== false) ? '&' : '?';
			$json['redirect'] = $target . $separator . 'customer_token=' . $this->session->data['customer_token'];
		} else {
			$json['redirect'] = $this->url->link('account/account', 'language=' . $this->config->get('config_language') . '&customer_token=' . $this->session->data['customer_token'], true);
		}

		$this->response->addHeader('Content-Type: application/json');
		$this->response->setOutput(json_encode($json));
	}

	/**
	 * Rate limiting helper
	 *
	 * @param string $key
	 * @param int    $maxAttempts
	 * @param int    $periodSeconds
	 */
	protected function checkRateLimit(string $key, int $maxAttempts = 30, int $periodSeconds = 60): bool {
		$ip = oc_get_ip();
		$cacheKey = 'rl_' . md5($key . '_' . $ip);
		$attempts = (int)$this->cache->get($cacheKey);

		if ($attempts >= $maxAttempts) {
			return false;
		}

		$this->cache->set($cacheKey, $attempts + 1, $periodSeconds);

		return true;
	}

	/**
	 * Public demo mode is set by the disposable container, never by the request.
	 */
	private function isSellerDemo(): bool {
		return defined('POOLBUY_SELLER_DEMO') && POOLBUY_SELLER_DEMO === true
			&& DB_DATABASE === 'poolbuy_demo' && in_array(DB_HOSTNAME, ['127.0.0.1', 'demo-db'], true)
			&& $this->config->get('module_poolbuy_status');
	}

	/**
	 * Only a signed-in customer or the holder of a recent registration session can see status.
	 */
	public function application(): void {
		$this->response->addHeader('Cache-Control: private, no-store');
		$lang = 'language=' . $this->config->get('config_language');
		$logged = (bool)$this->customer->isLogged();
		$receipt = $this->session->data['pb_application'] ?? [];
		$id = $logged ? (int)$this->customer->getId() : (int)(($receipt['expires'] ?? 0) > time() ? $receipt['id'] : 0);
		$data = [
			'logged'  => $logged,
			'demo'    => $this->isSellerDemo(),
			'state'   => 'unknown',
			'refresh' => $this->url->link('extension/poolbuy/auth.application', $lang, true),
			'login'   => $this->url->link('account/login', $lang, true),
			'hub'     => $this->url->link('extension/poolbuy/seller', $lang, true),
			'apply'   => $this->url->link('extension/poolbuy/seller.register', $lang, true),
			'notice'  => $this->session->data['pb_demo_notice'] ?? ''
		];
		unset($this->session->data['pb_demo_notice']);
		if ($id && $this->config->get('module_poolbuy_status')) {
			$row = $this->db->query("SELECT c.status AS enabled, c.customer_group_id, s.seller_id, s.status AS publishing,
				s.gst_verified, EXISTS(SELECT 1 FROM `" . DB_PREFIX . "customer_approval` a
				WHERE a.customer_id = c.customer_id AND a.type = 'customer') AS waiting
				FROM `" . DB_PREFIX . "customer` c LEFT JOIN `" . DB_PREFIX . "poolbuy_seller` s ON s.customer_id = c.customer_id
				WHERE c.customer_id = " . $id . " AND c.store_id = " . (int)$this->config->get('config_store_id') . " LIMIT 1")->row;
			if ($row && ($logged || (int)$row['customer_group_id'] === 3)) {
				if (!$row['enabled']) {
					$data['state'] = $row['waiting'] ? 'pending' : 'inactive';
				} elseif (!$row['seller_id']) {
					$data['state'] = 'apply';
				} else {
					$data['state'] = $row['publishing'] ? 'approved' : 'draft';
				}
				$data['gst_verified'] = !empty($row['gst_verified']);
			}
		}
		if ($data['demo'] && !$logged) {
			$this->session->data['pb_demo_nonce'] ??= bin2hex(random_bytes(32));
			$data['nonce'] = $this->session->data['pb_demo_nonce'];
			$data['demo_action'] = $this->url->link('extension/poolbuy/auth.demoSeller', $lang, true);
		}
		$this->document->setTitle('Seller application | PoolBuy');
		$data['header'] = $this->load->controller('common/header');
		$data['footer'] = $this->load->controller('common/footer');
		$this->response->setOutput($this->load->view('extension/poolbuy/poolbuy/application', $data));
	}

	/**
	 * Create a fresh, unverified draft workspace. No shared password or approval override.
	 */
	public function demoSeller(): void {
		$lang = 'language=' . $this->config->get('config_language');
		$token = $this->request->post['nonce'] ?? null;
		$expected = $this->session->data['pb_demo_nonce'] ?? '';
		if (!$this->isSellerDemo() || $this->customer->isLogged()
			|| ($this->request->server['REQUEST_METHOD'] ?? '') !== 'POST'
			|| !$expected || !is_string($token) || !hash_equals($expected, $token)) {
			$this->response->addHeader('HTTP/1.1 403 Forbidden');
			$this->response->setOutput('Demo access unavailable. Open Seller access from the storefront and try again.');

			return;
		}
		unset($this->session->data['pb_demo_nonce']);
		if (!$this->checkRateLimit('seller_demo', 6, 300)) {
			$this->session->data['pb_demo_notice'] = 'Too many demo sessions. Try again later.';
			$this->response->redirect($this->url->link('extension/poolbuy/auth.application', $lang, true));

			return;
		}
		$this->load->model('account/customer');
		$this->load->model('extension/poolbuy/poolbuy/seller');
		$tag = bin2hex(random_bytes(12));
		$email = 'seller-' . $tag . '@example.invalid';
		$password = bin2hex(random_bytes(24));
		$profile = [
			'customer_group_id' => 1,
			'firstname'         => 'Demo',
			'lastname'          => 'Seller',
			'email'             => $email,
			'telephone'         => '',
			'custom_field'      => []
		];
		$this->db->query('START TRANSACTION');

		try {
			$id = $this->model_account_customer->addCustomer($profile + ['password' => $password, 'newsletter' => 0]);
			$this->model_extension_poolbuy_poolbuy_seller->addSeller($id, [
				'name' => 'Sample Studio ' . substr($tag, 0, 8), 'location' => 'Lucknow'
			]);
			if (!$this->customer->login($email, $password) || (int)$this->customer->getId() !== $id) {
				throw new \RuntimeException('Demo sign-in unavailable');
			}
			$this->db->query('COMMIT');
		} catch (\Throwable $error) {
			$this->db->query('ROLLBACK');
			$this->customer->logout();
			$this->session->data['pb_demo_notice'] = 'Could not start a demo session. Try again later.';
			$this->response->redirect($this->url->link('extension/poolbuy/auth.application', $lang, true));

			return;
		}
		unset($this->session->data['order_id'], $this->session->data['login_token'],
			$this->session->data['shipping_method'], $this->session->data['payment_method']);
		$this->session->data['customer'] = ['customer_id' => $id] + $profile;
		$this->session->data['customer_token'] = oc_token(26);
		$this->session->data['pb_demo_seller'] = $id;
		$this->response->redirect($this->url->link('extension/poolbuy/seller', $lang, true));
	}

	/**
	 * Issue a short-lived nearby token to the current demo buyer.
	 *
	 * @return void
	 */
	public function buyerToken(): void {
		$this->response->addHeader('Content-Type: application/json');
		$this->response->addHeader('Cache-Control: private, no-store');

		if (!defined('POOLBUY_SELLER_DEMO') || !POOLBUY_SELLER_DEMO || !is_readable('/run/poolbuy/buyer.pem') || !$this->customer->isLogged() || isset($this->session->data['pb_demo_seller']) || ($this->request->server['REQUEST_METHOD'] ?? '') !== 'POST' || ($this->request->server['HTTP_X_POOLBUY_REQUEST'] ?? '') !== 'nearby') {
			$this->response->addHeader($this->request->server['SERVER_PROTOCOL'] . ' 403 Forbidden');
			$this->response->setOutput('{"error":"Buyer login required"}');

			return;
		}

		$id = (int)$this->customer->getId();
		$this->db->query("INSERT INTO `" . DB_PREFIX . "pb_buyer_subject` SET `customer_id` = '" . (int)$id . "', `subject` = UUID() ON DUPLICATE KEY UPDATE `customer_id` = `customer_id`");
		$row = $this->db->query("SELECT `subject` FROM `" . DB_PREFIX . "pb_buyer_subject` WHERE `customer_id` = '" . (int)$id . "'")->row;
		$encode = static fn (string $value): string => rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
		$now = time();
		$claims = [
			'iss'   => 'poolbuy-demo',
			'aud'   => 'poolbuy-nearby',
			'sub'   => $row['subject'],
			'iat'   => $now,
			'exp'   => $now + 180,
			'scope' => 'nearby.read nearby.write'
		];
		$input = $encode('{"alg":"RS256","typ":"JWT"}') . '.' . $encode((string)json_encode($claims));

		if (!openssl_sign($input, $signature, 'file:///run/poolbuy/buyer.pem', OPENSSL_ALGO_SHA256)) {
			$this->response->addHeader($this->request->server['SERVER_PROTOCOL'] . ' 503 Service Unavailable');
			$this->response->setOutput('{"error":"Authentication unavailable"}');

			return;
		}

		$this->response->setOutput((string)json_encode(['access_token' => $input . '.' . $encode($signature), 'expires_in' => 180]));
	}
}
