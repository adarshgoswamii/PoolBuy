<?php
namespace Opencart\Catalog\Controller\Extension\Poolbuy;

use Opencart\System\Library\Extension\Poolbuy\PoolCalculator;
use Opencart\System\Library\Extension\Poolbuy\PoolPresenter;

/**
 * Class Join
 *
 * The four step commitment flow: quantity, price breakdown, shipping, confirm.
 *
 * Route: index.php?route=extension/poolbuy/join&pool_id=N
 *
 * Implemented as a server rendered multi step page rather than the JavaScript
 * modal in the design. The visual treatment is the same modal panel, but a real
 * page means the flow works without JavaScript, survives a refresh, and can be
 * returned to - which matters when the thing being submitted is a binding
 * purchase commitment.
 *
 * Nothing the browser sends is trusted: the quantity is re-clamped and the price
 * is recomputed from the database on every step and again inside the transaction
 * that writes the reservation.
 *
 * @package Opencart\Catalog\Controller\Extension\Poolbuy
 */
class Join extends \Opencart\System\Engine\Controller {
	private const STEP_QUANTITY = 1;
	private const STEP_BREAKDOWN = 2;
	private const STEP_SHIPPING = 3;
	private const STEP_CONFIRMED = 4;

	/**
	 * Index
	 *
	 * @return \Opencart\System\Engine\Action|null
	 */
	public function index(): ?\Opencart\System\Engine\Action {
		// Normalize any HTML entity escaped GET parameters that may arrive from encoded links (e.g. amp;pool_id -> pool_id)
		foreach ($this->request->get as $key => $value) {
			if (str_starts_with($key, 'amp;')) {
				$clean_key = substr($key, 4);
				if (!isset($this->request->get[$clean_key])) {
					$this->request->get[$clean_key] = $value;
				}
			}
		}

		$this->load->language('extension/poolbuy/poolbuy/join');

		$language = (string)$this->config->get('config_language');

		$pool_id = (int)($this->request->get['pool_id'] ?? 0);

		// A commitment is tied to an account, so require a login and come back here
		if (!$this->customer->isLogged()) {
			$this->session->data['redirect'] = $this->url->link('extension/poolbuy/join', 'language=' . $language . '&pool_id=' . $pool_id);

			$this->response->redirect($this->url->link('account/login', 'language=' . $language));

			return null;
		}

		$this->load->model('extension/poolbuy/poolbuy/pool');
		$this->load->model('extension/poolbuy/poolbuy/reservation');

		$pool = $this->model_extension_poolbuy_poolbuy_pool->getPool($pool_id);

		if (!$pool) {
			return new \Opencart\System\Engine\Action('error/not_found');
		}

		$symbol = (string)$this->config->get('module_poolbuy_currency_symbol');
		$gst_rate = (float)$this->config->get('module_poolbuy_gst_rate');
		$fee_rate = (float)$this->config->get('module_poolbuy_platform_fee');

		$tiers = $this->model_extension_poolbuy_poolbuy_pool->getTiers($pool_id);

		$view = PoolPresenter::present($pool, $tiers, ['symbol' => $symbol]);

		// Every figure this controller formats must use the POOL's currency, not the
		// store default, so the join flow cannot show a price in a different currency
		// from the marketplace listing the buyer arrived from.
		$symbol = (string)$view['currency_symbol'];
		$decimals = (int)$view['currency_decimals'];

		$this->document->setTitle($this->language->get('heading_title'));

		$data['pool'] = $view;
		$data['hint'] = PoolPresenter::hint($view);
		$data['progress_modifier'] = PoolPresenter::progressModifier($view);

		$data['product_href'] = $this->url->link('product/product', 'language=' . $language . '&product_id=' . $view['product_id']);
		$data['marketplace'] = $this->url->link('extension/poolbuy/pool', 'language=' . $language);
		$data['account'] = $this->url->link('extension/poolbuy/account', 'language=' . $language);
		$data['action'] = $this->url->link('extension/poolbuy/join', 'language=' . $language . '&pool_id=' . $pool_id);
		$data['pool_id'] = $pool_id;

		$data['breadcrumbs'] = [
			['text' => $this->language->get('text_home'), 'href' => $this->url->link('common/home', 'language=' . $language)],
			['text' => $this->language->get('text_marketplace'), 'href' => $data['marketplace']],
			['text' => $this->language->get('heading_title'), 'href' => $data['action']]
		];

		// ---- Blocking conditions, checked before any step is rendered
		$existing = $this->model_extension_poolbuy_poolbuy_reservation->getActiveReservation($pool_id, (int)$this->customer->getId());

		$data['blocked'] = '';

		if ($existing) {
			$data['blocked'] = 'already_joined';
			$data['existing_quantity'] = (int)$existing['quantity'];
			$data['existing_reference'] = (string)$existing['reference'];
		} elseif (!$view['is_open']) {
			$data['blocked'] = $view['is_complete'] ? 'complete' : 'closed';
		}

		$data['step'] = self::STEP_QUANTITY;
		$data['error'] = '';
		$data['errors'] = [];

		if (empty($this->session->data['pb_join_token'])) {
			$this->session->data['pb_join_token'] = bin2hex(random_bytes(16));
		}
		$data['join_token'] = $this->session->data['pb_join_token'];

		if (!$data['blocked']) {
			$this->runFlow($data, $pool, $view, $tiers, $gst_rate, $fee_rate, $symbol);
		}

		$data['step_total'] = self::STEP_CONFIRMED;
		$data['step_title'] = $this->language->get('text_step_' . $data['step'] . '_title');
		$data['pb_active'] = 'pools';

		$data['column_left'] = $this->load->controller('common/column_left');
		$data['column_right'] = $this->load->controller('common/column_right');
		$data['content_top'] = $this->load->controller('common/content_top');
		$data['content_bottom'] = $this->load->controller('common/content_bottom');
		$data['footer'] = $this->load->controller('common/footer');
		$data['header'] = $this->load->controller('common/header');

		$this->response->setOutput($this->load->view('extension/poolbuy/poolbuy/join', $data));

		return null;
	}

	/**
	 * AJAX endpoint to add delivery address directly from join-pool flow
	 *
	 * Route: extension/poolbuy/join.addAddress
	 *
	 * @return void
	 */
	public function addAddress(): void {
		$this->load->language('extension/poolbuy/poolbuy/join');
		$this->response->addHeader('Content-Type: application/json');

		$json = [];

		if (!$this->customer->isLogged()) {
			$json['error'] = 'Please sign in to save your delivery address.';
			$this->response->setOutput(json_encode($json));

			return;
		}

		if (!$this->hasValidJoinToken()) {
			$json['error'] = 'Invalid or expired reservation session. Reload the page and try again.';
			$this->response->setOutput(json_encode($json));

			return;
		}

		$customer_id = (int)$this->customer->getId();

		$fullname = trim((string)($this->request->post['fullname'] ?? ''));
		$phone = trim((string)($this->request->post['phone'] ?? ''));
		$company = trim((string)($this->request->post['company'] ?? ''));
		$gstin = strtoupper(trim((string)($this->request->post['gstin'] ?? '')));
		$address_1 = trim((string)($this->request->post['address_1'] ?? ''));
		$address_2 = trim((string)($this->request->post['address_2'] ?? ''));
		$landmark = trim((string)($this->request->post['landmark'] ?? ''));
		$city = trim((string)($this->request->post['city'] ?? ''));
		$postcode = trim((string)($this->request->post['postcode'] ?? ''));
		$zone_id = (int)($this->request->post['zone_id'] ?? 0);
		$is_default = !empty($this->request->post['is_default']);

		$errors = [];

		if (mb_strlen($fullname) < 2) {
			$errors['fullname'] = 'Please enter your full name (at least 2 characters).';
		}

		// Phone validation: 10 digits Indian mobile format
		$clean_phone = preg_replace('/[^0-9]/', '', $phone);
		if (strlen($clean_phone) === 12 && substr($clean_phone, 0, 2) === '91') {
			$clean_phone = substr($clean_phone, 2);
		}
		if (!preg_match('/^[6-9]\d{9}$/', $clean_phone)) {
			$errors['phone'] = 'Please enter a valid 10-digit Indian mobile number.';
		}

		if (mb_strlen($address_1) < 3) {
			$errors['address_1'] = 'Address Line 1 must be at least 3 characters.';
		}

		if (!preg_match('/^[1-9][0-9]{5}$/', $postcode)) {
			$errors['postcode'] = 'Please enter a valid 6-digit Indian PIN code.';
		}

		if (mb_strlen($city) < 2) {
			$errors['city'] = 'Please enter your city/district.';
		}

		if ($zone_id <= 0) {
			$errors['zone_id'] = 'Please select your state.';
		}

		if ($gstin !== '' && !preg_match('/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/', $gstin)) {
			$errors['gstin'] = 'Please enter a valid 15-character GSTIN (or leave blank).';
		}

		if ($errors) {
			$json['errors'] = $errors;
			$this->response->setOutput(json_encode($json));

			return;
		}

		// Split full name into firstname and lastname
		$name_parts = explode(' ', $fullname, 2);
		$firstname = $name_parts[0];
		$lastname = $name_parts[1] ?? '.';

		// Combine address_2 and landmark cleanly
		$final_address_2 = $address_2;
		if ($landmark !== '') {
			$final_address_2 = $final_address_2 !== '' ? $final_address_2 . ' (Near ' . $landmark . ')' : 'Near ' . $landmark;
		}

		$this->load->model('account/address');
		$this->load->model('localisation/zone');

		$zone_info = $this->model_localisation_zone->getZone($zone_id);
		$zone_name = $zone_info ? $zone_info['name'] : '';

		$custom_fields = [
			'phone'    => $clean_phone,
			'gstin'    => $gstin,
			'landmark' => $landmark
		];

		$address_data = [
			'firstname'    => $firstname,
			'lastname'     => $lastname,
			'company'      => $company,
			'address_1'    => $address_1,
			'address_2'    => $final_address_2,
			'postcode'     => $postcode,
			'city'         => $city,
			'zone_id'      => $zone_id,
			'country_id'   => 99, // India
			'custom_field' => $custom_fields,
			'default'      => $is_default ? 1 : 0
		];

		$address_id = $this->model_account_address->addAddress($customer_id, $address_data);

		// Also update customer phone if missing
		if ($clean_phone !== '') {
			$this->db->query("UPDATE `" . DB_PREFIX . "customer` SET `telephone` = '" . $this->db->escape($clean_phone) . "' WHERE `customer_id` = '" . (int)$customer_id . "' AND (`telephone` = '' OR `telephone` IS NULL)");
		}

		if ($is_default) {
			$this->db->query("UPDATE `" . DB_PREFIX . "address` SET `default` = '0' WHERE `customer_id` = '" . (int)$customer_id . "'");
			$this->db->query("UPDATE `" . DB_PREFIX . "address` SET `default` = '1' WHERE `address_id` = '" . (int)$address_id . "' AND `customer_id` = '" . (int)$customer_id . "'");
		}

		$formatted = $this->formatAddress($address_data + ['zone' => $zone_name, 'country' => 'India']);

		$address_payload = [
			'address_id'        => $address_id,
			'name'              => $fullname,
			'company'           => $company,
			'address_1'         => $address_1,
			'address_2'         => $final_address_2,
			'city'              => $city,
			'zone'              => $zone_name,
			'postcode'          => $postcode,
			'phone'             => $clean_phone,
			'gstin'             => $gstin,
			'is_default'        => $is_default,
			'formatted_address' => $formatted
		];

		$json = array_merge($json, $address_payload);
		$json['success'] = true;
		$json['address'] = $address_payload;

		$this->response->setOutput(json_encode($json));
	}

	private function hasValidJoinToken(): bool {
		$token = $this->request->post['join_token'] ?? null;
		$expected = $this->session->data['pb_join_token'] ?? '';

		return ($this->request->server['REQUEST_METHOD'] ?? '') === 'POST'
			&& is_string($token) && $expected !== '' && hash_equals($expected, $token);
	}

	/**
	 * Run Flow
	 *
	 * Decides which step to render and, on the final step, writes the reservation.
	 *
	 * @param array<string, mixed>             $data     passed by reference and populated for the view
	 * @param array<string, mixed>             $pool
	 * @param array<string, mixed>             $view
	 * @param array<int, array<string, mixed>> $tiers
	 * @param float                            $gst_rate
	 * @param float                            $fee_rate
	 * @param string                           $symbol
	 *
	 * @return void
	 */
	private function runFlow(array &$data, array $pool, array $view, array $tiers, float $gst_rate, float $fee_rate, string $symbol): void {
		$pool_id = (int)$pool['pool_id'];
		$customer_id = (int)$this->customer->getId();

		// Take the currency from the presented pool rather than the store setting, so
		// every figure this method formats is labelled in the currency the buyer is
		// actually committing in.
		$symbol = (string)$view['currency_symbol'];
		$decimals = (int)$view['currency_decimals'];

		$requested_step = (int)($this->request->post['step'] ?? 0);

		// Quantity always comes from the request, never from a hidden total, and is
		// clamped to what the pool can actually accept.
		$raw_quantity = $this->request->post['quantity'] ?? $this->request->get['quantity'] ?? $view['min_qty_per_buyer'];

		$quantity = PoolCalculator::clampQuantity(
			(int)$raw_quantity,
			(int)$view['min_qty_per_buyer'],
			(int)$view['max_qty_per_buyer'],
			(int)$view['remaining']
		);

		if ($quantity <= 0) {
			$data['blocked'] = 'full';

			return;
		}

		$data['quantity'] = $quantity;
		$data['quantity_min'] = (int)$view['min_qty_per_buyer'];
		$data['quantity_max'] = $view['max_qty_per_buyer'] > 0 ? min((int)$view['max_qty_per_buyer'], (int)$view['remaining']) : (int)$view['remaining'];
		$data['quantity_step'] = 5;

		// Price is always recomputed here. The forward looking quote is the price
		// the pool would be on once this buyer's units are added, so the figure
		// shown is the one they actually unlock.
		$unit_price = PoolCalculator::quoteUnitPrice($tiers, (int)$view['reserved_qty'], $quantity) ?? (float)$view['entry_price'];

		$data['unit_price'] = $unit_price;
		$data['unit_price_text'] = PoolPresenter::money($unit_price, $symbol, $decimals);

		// ---- Promotion.
		//
		// The code travels with the form through the steps so a refresh or a back
		// button does not silently drop a discount the buyer already applied. It is
		// re-resolved from the database on EVERY step and again inside the commit,
		// so the amount is never taken from the browser.
		$this->load->model('extension/poolbuy/poolbuy/promotion');

		$promo_code = trim((string)($this->request->post['promo_code'] ?? ''));
		$subtotal_before_discount = round($quantity * $unit_price, PoolCalculator::SCALE);

		$discount = 0.0;
		$promotion_id = 0;

		$data['promo'] = [
			'code'          => $promo_code,
			'applied'       => false,
			'error'         => '',
			'discount_text' => '',
			'pool_level'    => false,
			'name'          => ''
		];

		// A pool-level promotion applies to everyone automatically and outranks any
		// code a buyer might type. Show it as already applied.
		$pool_promotion = $this->model_extension_poolbuy_poolbuy_promotion->getPoolPromotion($pool_id);

		if ($pool_promotion) {
			$resolved = PoolCalculator::resolveDiscount($pool_promotion, $quantity, $subtotal_before_discount);

			if ($resolved['valid']) {
				$discount = $resolved['discount'];
				$promotion_id = (int)$pool_promotion['promotion_id'];

				$data['promo']['applied'] = true;
				$data['promo']['pool_level'] = true;
				$data['promo']['name'] = (string)$pool_promotion['name'];
				$data['promo']['discount_text'] = PoolPresenter::money($discount, $symbol, $decimals);
			}

			// If the buyer also typed a code, tell them plainly why it was not used
			// rather than dropping it without comment.
			if ($promo_code !== '') {
				$data['promo']['error'] = $this->language->get('error_promo_pool_promotion_applies');
			}
		} elseif ($promo_code !== '') {
			$quote = $this->model_extension_poolbuy_poolbuy_promotion->quote($promo_code, $pool_id, $quantity, $subtotal_before_discount);

			if ($quote['valid']) {
				$discount = $quote['discount'];
				$promotion_id = $quote['promotion_id'];

				$data['promo']['applied'] = true;
				$data['promo']['discount_text'] = PoolPresenter::money($discount, $symbol, $decimals);
			} else {
				// Specific, honest messaging per failure reason.
				$message = $this->language->get('error_promo_' . $quote['reason']);

				$data['promo']['error'] = $message !== 'error_promo_' . $quote['reason'] ? $message : $this->language->get('error_promo_not_found');
			}
		}

		$breakdown = PoolCalculator::priceBreakdown($quantity, $unit_price, $gst_rate, $fee_rate, 0.0, $discount);

		$data['breakdown'] = [
			'quantity'        => $breakdown['quantity'],
			'unit_price_text' => PoolPresenter::money($breakdown['unit_price'], $symbol, $decimals),
			'subtotal_text'   => PoolPresenter::money($breakdown['subtotal'], $symbol, $decimals),
			'has_discount'    => $breakdown['discount'] > 0,
			'discount_text'   => PoolPresenter::money($breakdown['discount'], $symbol, $decimals),
			'gst_text'        => PoolPresenter::money($breakdown['gst'], $symbol, $decimals),
			'fee_text'        => PoolPresenter::money($breakdown['platform_fee'], $symbol, $decimals),
			'total_text'      => PoolPresenter::money($breakdown['total'], $symbol, $decimals),
			'gst_rate'        => $gst_rate,
			'fee_rate'        => $fee_rate
		];

		// ---- Freight estimate.
		//
		// Freight is quoted for the pool and only divided for real when the pool
		// closes, so nothing is charged now and this figure is explicitly an
		// estimate. Like the price quote above it looks FORWARD: it assumes this
		// buyer's units join the pool, which is the number they can actually act
		// on. Because the same pool charge is spread over more units as the pool
		// fills, the estimate falls over time - that is the pooling benefit, and
		// the template says so.
		$freight_total = (float)$view['freight_total'];
		$projected_qty = (int)$view['reserved_qty'] + $quantity;

		$data['freight'] = ['has_freight' => false];

		if ($freight_total > 0 && $projected_qty > 0) {
			$per_unit = round($freight_total / $projected_qty, PoolCalculator::SCALE);
			$estimate = round($per_unit * $quantity, PoolCalculator::SCALE);

			$data['freight'] = [
				'has_freight'     => true,
				'pool_total_text' => PoolPresenter::money($freight_total, $symbol, $decimals),
				'per_unit_text'   => PoolPresenter::money($per_unit, $symbol, $decimals),
				'estimate_text'   => PoolPresenter::money($estimate, $symbol, $decimals),
				'projected_qty'   => $projected_qty
			];
		}

		// ---- Addresses for the shipping step. OpenCart 4.1 requires the customer id
		// explicitly, and passing it keeps the query scoped to this buyer.
		$this->load->model('account/address');
		$this->load->model('localisation/zone');

		$data['zones'] = $this->model_localisation_zone->getZonesByCountryId(99); // India
		$data['add_address_ajax'] = $this->url->link('extension/poolbuy/join.addAddress', 'language=' . $this->config->get('config_language'));

		$data['addresses'] = [];
		$customer_default_address_id = (int)$this->customer->getAddressId();
		$selected_address_id = (int)($this->request->post['address_id'] ?? 0);

		$has_selected = false;

		foreach ($this->model_account_address->getAddresses($customer_id) as $address) {
			$aid = (int)$address['address_id'];
			$is_default = !empty($address['default']) || ($aid === $customer_default_address_id);
			$is_selected = ($selected_address_id > 0) ? ($aid === $selected_address_id) : $is_default;

			if ($is_selected) {
				$has_selected = true;
			}

			$cf = $address['custom_field'] ?? [];
			if (is_string($cf)) {
				$cf = json_decode($cf, true) ?: [];
			}
			$phone = $cf['phone'] ?? ($this->customer->getTelephone() ?: '');
			$gstin = $cf['gstin'] ?? '';

			$data['addresses'][] = [
				'address_id' => $aid,
				'name'       => trim(($address['firstname'] ?? '') . ' ' . ($address['lastname'] ?? '')),
				'company'    => $address['company'] ?? '',
				'address_1'  => $address['address_1'] ?? '',
				'address_2'  => $address['address_2'] ?? '',
				'city'       => $address['city'] ?? '',
				'zone'       => $address['zone'] ?? '',
				'postcode'   => $address['postcode'] ?? '',
				'phone'      => $phone,
				'gstin'      => $gstin,
				'is_default' => $is_default,
				'label'      => $this->formatAddress($address),
				'selected'   => $is_selected
			];
		}

		if (!empty($data['addresses']) && !$has_selected) {
			$data['addresses'][0]['selected'] = true;
		}

		$data['address_add'] = $this->url->link('account/address.form', 'language=' . $this->config->get('config_language'));

		$address_id = (int)($this->request->post['address_id'] ?? 0);

		// ---- Step routing. Each step validates before advancing.
		switch ($requested_step) {
			case self::STEP_QUANTITY:
				// Submitted the quantity, show the breakdown
				$data['step'] = self::STEP_BREAKDOWN;
				break;

			case self::STEP_BREAKDOWN:
				// Accepted the breakdown, choose shipping
				$data['step'] = self::STEP_SHIPPING;
				break;

			case self::STEP_SHIPPING:
				if (!$this->hasValidJoinToken()) {
					$data['step'] = self::STEP_SHIPPING;
					$data['error'] = 'Invalid or expired reservation session. Reload the page and try again.';
					break;
				}
				// Confirming. Check idempotency: if already confirmed for this buyer, show confirmed state
				$existing_on_confirm = $this->model_extension_poolbuy_poolbuy_reservation->getActiveReservation($pool_id, $customer_id);
				if ($existing_on_confirm) {
					$data['step'] = self::STEP_CONFIRMED;
					$data['reference'] = $existing_on_confirm['reference'];
					$data['confirmed_quantity'] = (int)$existing_on_confirm['quantity'];
					$data['pool']['reserved_qty'] = (int)$pool['reserved_qty'];
					$data['pool']['fill'] = PoolCalculator::fillPercentage((int)$pool['reserved_qty'], (int)$view['moq_target']);
					$data['pool']['remaining'] = PoolCalculator::unitsRemaining((int)$pool['reserved_qty'], (int)$view['moq_target']);
					break;
				}

				if (!$data['addresses']) {
					$data['step'] = self::STEP_SHIPPING;
					$data['errors']['address'] = $this->language->get('error_no_address');

					break;
				}

				$valid_address = false;

				foreach ($data['addresses'] as $address) {
					if ($address['address_id'] === $address_id) {
						$valid_address = true;

						break;
					}
				}

				if (!$valid_address) {
					$data['step'] = self::STEP_SHIPPING;
					$data['errors']['address'] = $this->language->get('error_address');

					break;
				}

				$result = $this->model_extension_poolbuy_poolbuy_reservation->addReservation($pool_id, $customer_id, $quantity, [
					'address_id'      => $address_id,
					'unit_price'      => $unit_price,
					'shipping_cost'   => 0.0,
					'promotion_id'    => $promotion_id,
					'discount_total'  => $discount,
					'shipping_method' => [
						'code'  => 'poolbuy.pool_freight',
						'title' => $this->language->get('text_freight_title'),
						'terms' => (string)$view['shipping_terms'],
						'lead'  => (string)$view['lead_time']
					]
				]);

				if ($result['success']) {
					unset($this->session->data['pb_join_token']);
					// Take the redemption only now that a commitment actually exists.
					// A buyer-scoped code consumes one of its limited uses; a
					// pool-level code applies to everyone and is not rationed per
					// buyer, so it is recorded without competing for a quota.
					if ($promotion_id > 0 && $discount > 0 && !empty($result['reservation_id'])) {
						$claimed = $this->model_extension_poolbuy_poolbuy_promotion->claim(
							$promotion_id,
							(int)$result['reservation_id'],
							$customer_id,
							$discount
						);

						// Lost the race for the last redemption between quoting and
						// committing. The commitment stands - it is valid without the
						// discount - but the buyer must not be charged as if the code
						// had applied, so the discount is removed and said out loud.
						if (!$claimed && !$pool_promotion) {
							$this->model_extension_poolbuy_poolbuy_reservation->clearDiscount((int)$result['reservation_id']);

							$discount = 0.0;
							$data['promo']['applied'] = false;
							$data['promo']['error'] = $this->language->get('error_promo_exhausted');
						}
					}

					$data['step'] = self::STEP_CONFIRMED;
					$data['reference'] = $result['reference'];
					$data['confirmed_quantity'] = $quantity;

					// Reflect the new pool state on the confirmation screen
					$data['pool']['reserved_qty'] = $result['reserved_qty'];
					$data['pool']['fill'] = PoolCalculator::fillPercentage($result['reserved_qty'], (int)$view['moq_target']);
					$data['pool']['remaining'] = PoolCalculator::unitsRemaining($result['reserved_qty'], (int)$view['moq_target']);
				} else {
					// Report the reason honestly rather than a generic failure
					$data['step'] = self::STEP_SHIPPING;
					$data['error'] = $this->language->get('error_' . $result['error']) ?: $this->language->get('error_exception');
				}

				break;

			default:
				$data['step'] = self::STEP_QUANTITY;
				break;
		}
	}

	/**
	 * Format Address
	 *
	 * A single line label for the address picker.
	 *
	 * @param array<string, mixed> $address
	 *
	 * @return string
	 */
	private function formatAddress(array $address): string {
		$parts = [
			trim(($address['firstname'] ?? '') . ' ' . ($address['lastname'] ?? '')),
			$address['company'] ?? '',
			$address['address_1'] ?? '',
			$address['address_2'] ?? '',
			$address['city'] ?? '',
			$address['zone'] ?? '',
			$address['postcode'] ?? '',
			$address['country'] ?? ''
		];

		return implode(', ', array_filter(array_map('trim', array_map('strval', $parts))));
	}
}
