<?php
namespace Opencart\Catalog\Controller\Common;

use Opencart\System\Library\Extension\Poolbuy\LocationHelper;

/**
 * Class Header
 *
 * Can be called from $this->load->controller('common/header');
 *
 * @package Opencart\Catalog\Controller\Common
 */
class Header extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return string
	 */
	public function index(): string {
		// Analytics
		$data['analytics'] = [];

		if (!$this->config->get('config_cookie_id') || (isset($this->request->cookie['policy']) && $this->request->cookie['policy'])) {
			// Extension
			$this->load->model('setting/extension');

			$analytics = $this->model_setting_extension->getExtensionsByType('analytics');

			foreach ($analytics as $analytic) {
				if ($this->config->get('analytics_' . $analytic['code'] . '_status')) {
					$data['analytics'][] = $this->load->controller('extension/' . $analytic['extension'] . '/analytics/' . $analytic['code'], $this->config->get('analytics_' . $analytic['code'] . '_status'));
				}
			}
		}

		$data['lang'] = $this->language->get('code');
		$data['direction'] = $this->language->get('direction');

		$data['title'] = $this->document->getTitle();
		$data['base'] = $this->config->get('config_url');
		$data['description'] = $this->document->getDescription();
		$data['keywords'] = $this->document->getKeywords();

		// Hard coding css, so they can be replaced via the event's system.
		$data['bootstrap'] = 'catalog/view/stylesheet/bootstrap.css';
		$data['icons'] = 'catalog/view/stylesheet/fonts/fontawesome/css/all.min.css';
		$data['stylesheet'] = 'catalog/view/stylesheet/stylesheet.css';

		// Hard coding scripts, so they can be replaced via the event's system.
		$data['jquery'] = 'catalog/view/javascript/jquery/jquery-3.7.1.min.js';

		$data['links'] = $this->document->getLinks();
		$data['styles'] = $this->document->getStyles();
		$data['scripts'] = $this->document->getScripts('header');

		$data['name'] = $this->config->get('config_name');

		// Fav icon
		if (is_file(DIR_IMAGE . $this->config->get('config_icon'))) {
			$data['icon'] = $this->config->get('config_url') . 'image/' . $this->config->get('config_icon');
		} else {
			$data['icon'] = '';
		}

		if (is_file(DIR_IMAGE . $this->config->get('config_logo'))) {
			$data['logo'] = $this->config->get('config_url') . 'image/' . $this->config->get('config_logo');
		} else {
			$data['logo'] = '';
		}

		$this->load->language('common/header');

		// Wishlist
		if ($this->customer->isLogged()) {
			$this->load->model('account/wishlist');

			$data['text_wishlist'] = sprintf($this->language->get('text_wishlist'), $this->model_account_wishlist->getTotalWishlist($this->customer->getId()));
		} else {
			$data['text_wishlist'] = sprintf($this->language->get('text_wishlist'), (isset($this->session->data['wishlist']) ? count($this->session->data['wishlist']) : 0));
		}

		$data['home'] = $this->url->link('common/home', 'language=' . $this->config->get('config_language'));
		$data['wishlist'] = $this->url->link('account/wishlist', 'language=' . $this->config->get('config_language') . (isset($this->session->data['customer_token']) ? '&customer_token=' . $this->session->data['customer_token'] : ''));
		$data['logged'] = $this->customer->isLogged();

		if (!$this->customer->isLogged()) {
			$data['register'] = $this->url->link('account/register', 'language=' . $this->config->get('config_language'));
			$data['login'] = $this->url->link('account/login', 'language=' . $this->config->get('config_language'));

			$data['customer_firstname'] = '';
			$data['customer_fullname'] = '';
			$data['account_button_label'] = $this->language->get('text_signin');
			$data['account_button_title'] = $this->language->get('text_account');
			$data['account_button_aria'] = $this->language->get('text_account');
		} else {
			$data['account'] = $this->url->link('account/account', 'language=' . $this->config->get('config_language') . '&customer_token=' . $this->session->data['customer_token']);
			$data['order'] = $this->url->link('account/order', 'language=' . $this->config->get('config_language') . '&customer_token=' . $this->session->data['customer_token']);
			$data['transaction'] = $this->url->link('account/transaction', 'language=' . $this->config->get('config_language') . '&customer_token=' . $this->session->data['customer_token']);
			$data['download'] = $this->url->link('account/download', 'language=' . $this->config->get('config_language') . '&customer_token=' . $this->session->data['customer_token']);
			$data['logout'] = $this->url->link('account/logout', 'language=' . $this->config->get('config_language'));

			$customer_firstname = trim((string)$this->customer->getFirstName());
			$customer_lastname = trim((string)$this->customer->getLastName());
			$customer_fullname = trim($customer_firstname . ' ' . $customer_lastname);

			$data['customer_firstname'] = htmlspecialchars($customer_firstname, ENT_QUOTES, 'UTF-8');
			$data['customer_fullname'] = htmlspecialchars($customer_fullname, ENT_QUOTES, 'UTF-8');

			$display_label = $customer_firstname !== '' ? $customer_firstname : $this->language->get('text_account');
			$data['account_button_label'] = htmlspecialchars($display_label, ENT_QUOTES, 'UTF-8');
			$data['account_button_title'] = sprintf($this->language->get('text_account_title'), htmlspecialchars($customer_fullname ?: $display_label, ENT_QUOTES, 'UTF-8'));
			$data['account_button_aria'] = sprintf($this->language->get('text_account_aria'), htmlspecialchars($customer_fullname ?: $display_label, ENT_QUOTES, 'UTF-8'));
		}

		$data['shopping_cart'] = $this->url->link('checkout/cart', 'language=' . $this->config->get('config_language'));
		$data['checkout'] = $this->url->link('checkout/checkout', 'language=' . $this->config->get('config_language'));
		$data['contact'] = $this->url->link('information/contact', 'language=' . $this->config->get('config_language'));
		$data['telephone'] = $this->config->get('config_telephone');

		// PoolBuy Location Selector Integration: validated server-side rendering
		if (!class_exists('Opencart\System\Library\Extension\Poolbuy\LocationHelper')) {
			$locHelperPath = DIR_EXTENSION . 'poolbuy/system/library/location_helper.php';
			if (is_file($locHelperPath)) {
				require_once($locHelperPath);
			}
		}

		$rawLocationCookie = (string)($this->request->cookie['pb_loc'] ?? $_COOKIE['pb_loc'] ?? '');
		$location = LocationHelper::validateLocationCookie($rawLocationCookie);
		$data['pb_location'] = $location;
		$data['pb_location_label'] = $location['label'];
		$data['pb_location_title'] = sprintf($this->language->get('text_location_aria'), $location['label']);
		$data['pb_location_aria'] = sprintf($this->language->get('text_location_aria'), $location['label']);

		$indianZones = LocationHelper::getIndianZones($this->db, $this->cache);
		$data['pb_indian_zones'] = $indianZones;
		$data['pb_loc_config_json'] = json_encode([
			'currentLocation' => $location,
			'popular'         => ['Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Ahmedabad'],
			'states'          => $indianZones,
			'assetUrl'        => 'catalog/view/javascript/pb-locations.json',
			'pincodeApi'      => 'https://api.postalpincode.in/pincode/'
		], JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);

		$data['language'] = $this->load->controller('common/language');
		$data['currency'] = $this->load->controller('common/currency');
		$data['search'] = $this->load->controller('common/search');
		$data['cart'] = $this->load->controller('common/cart');
		$data['menu'] = $this->load->controller('common/menu');

		// PoolBuy: surface the seller portal only to customers who are actually linked
		// to a seller profile. Guarded so that disabling or removing the extension
		// restores stock behaviour - the header renders on every page, so a missing
		// extension must never be able to break the site.
		$data['poolbuy_seller'] = '';

		if ($this->config->get('module_poolbuy_status') && $this->customer->isLogged() && is_file(DIR_EXTENSION . 'poolbuy/catalog/model/poolbuy/seller.php')) {
			$this->load->model('extension/poolbuy/poolbuy/seller');

			if ($this->model_extension_poolbuy_poolbuy_seller->getSellerByCustomerId((int)$this->customer->getId())) {
				$data['poolbuy_seller'] = $this->url->link('extension/poolbuy/seller', 'language=' . $this->config->get('config_language'));
			}
		}

		// Top contact bar data (B2B okquoted-style top bar)
		$language = (string)$this->config->get('config_language');
		$raw_phone_1 = trim((string)$this->config->get('config_telephone'));
		$raw_phone_2 = trim((string)$this->config->get('config_telephone_2'));
		$raw_phone_3 = trim((string)$this->config->get('config_telephone_3'));

		$phones = [];
		if ($raw_phone_1 !== '' && $raw_phone_1 !== '123456789') {
			if (strpos($raw_phone_1, ',') !== false || strpos($raw_phone_1, '/') !== false) {
				foreach (preg_split('/[,\/]+/', $raw_phone_1) as $p) {
					$p = trim($p);
					if ($p !== '') {
						$clean_tel = preg_replace('/[^0-9+]/', '', $p);
						$phones[] = ['display' => $p, 'tel' => $clean_tel ?: $p];
					}
				}
			} else {
				$clean_tel = preg_replace('/[^0-9+]/', '', $raw_phone_1);
				$phones[] = ['display' => $raw_phone_1, 'tel' => $clean_tel ?: $raw_phone_1];
			}
		}
		if ($raw_phone_2 !== '') {
			$clean_tel = preg_replace('/[^0-9+]/', '', $raw_phone_2);
			$phones[] = ['display' => $raw_phone_2, 'tel' => $clean_tel ?: $raw_phone_2];
		}
		if ($raw_phone_3 !== '') {
			$clean_tel = preg_replace('/[^0-9+]/', '', $raw_phone_3);
			$phones[] = ['display' => $raw_phone_3, 'tel' => $clean_tel ?: $raw_phone_3];
		}

		// Deduplicate phones and eliminate identical placeholders
		$unique_phones = [];
		$seen_tels = [];
		foreach ($phones as $p) {
			$tel_key = preg_replace('/[^0-9]/', '', (string)$p['tel']);
			if ($tel_key === '') {
				$tel_key = trim((string)$p['display']);
			}
			if (!isset($seen_tels[$tel_key])) {
				$seen_tels[$tel_key] = true;
				$unique_phones[] = $p;
			}
		}

		// Fallback to single primary placeholder if no phone configured
		if (empty($unique_phones)) {
			$unique_phones = [
				['display' => '+91 80000 00000', 'tel' => '+918000000000']
			];
		}

		$data['topbar_phones'] = $unique_phones;
		$data['topbar_phone_primary'] = $unique_phones[0];
		$data['topbar_extra_phones'] = array_slice($unique_phones, 1);
		$data['topbar_extra_count'] = count($data['topbar_extra_phones']);

		$raw_email = trim((string)$this->config->get('config_email'));
		if ($raw_email !== '' && $raw_email !== 'email@example.com') {
			$data['topbar_email'] = $raw_email;
		} else {
			$data['topbar_email'] = 'hello@poolbuy.in';
		}

		// Language keys for Top Utility Bar
		$data['text_topbar_about'] = $this->language->get('text_topbar_about');
		$data['text_topbar_contact'] = $this->language->get('text_topbar_contact');
		$data['text_topbar_seller'] = $this->language->get($data['poolbuy_seller'] ? 'text_pb_seller_hub' : 'text_topbar_seller');
		$data['text_topbar_help'] = $this->language->get('text_topbar_help');
		$data['text_topbar_book_call'] = $this->language->get('text_topbar_book_call');
		$data['text_topbar_more'] = $this->language->get('text_topbar_more');
		$data['text_topbar_home'] = $this->language->get('text_topbar_home');
		$data['text_topbar_extra_phones'] = $this->language->get('text_topbar_extra_phones');

		$data['topbar_about_url'] = $this->url->link('information/information', 'language=' . $language . '&information_id=1');
		$data['topbar_contact_url'] = $this->url->link('information/contact', 'language=' . $language);
		$data['topbar_seller_url'] = '';
		if ($this->config->get('module_poolbuy_status')) {
			$data['topbar_seller_url'] = $data['poolbuy_seller'] ?: $this->url->link('extension/poolbuy/seller.register', 'language=' . $language);
			if ($this->customer->isLogged()) {
				$data['pb_pools_url'] = $this->url->link('extension/poolbuy/account', 'language=' . $language);
				$data['pb_rfqs_url'] = $this->url->link('extension/poolbuy/rfq', 'language=' . $language);
			}
		}
		$data['topbar_help_url'] = $this->url->link('information/contact', 'language=' . $language);
		$data['topbar_book_call_url'] = $this->url->link('information/contact', 'language=' . $language);

		return $this->load->view('common/header', $data);
	}
}
