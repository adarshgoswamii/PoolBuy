<?php
namespace Opencart\Catalog\Controller\Extension\Opencart\Module;
/**
 * Class Account
 *
 * @package Opencart\Catalog\Controller\Extension\Opencart\Module
 */
class Account extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return string
	 */
	public function index(): string {
		// Never render the account module for logged-out visitors on any page
		if (!$this->customer->isLogged()) {
			return '';
		}

		$this->load->language('extension/opencart/module/account');

		$token = isset($this->session->data['customer_token']) ? '&customer_token=' . $this->session->data['customer_token'] : '';
		$lang = 'language=' . $this->config->get('config_language');

		$data['logged'] = true;
		$data['active_route'] = (string)($this->request->get['route'] ?? 'account/account');

		$data['account'] = $this->url->link('account/account', $lang . $token);
		$data['my_pools'] = $this->url->link('extension/poolbuy/account', $lang . $token);
		$data['order'] = $this->url->link('account/order', $lang . $token);
		$data['transaction'] = $this->url->link('account/transaction', $lang . $token);
		$data['address'] = $this->url->link('account/address', $lang . $token);
		$data['payment_method'] = $this->url->link('account/payment_method', $lang . $token);
		$data['wishlist'] = $this->url->link('account/wishlist', $lang . $token);
		$data['logout'] = $this->url->link('account/logout', $lang);

		return $this->load->view('extension/opencart/module/account', $data);
	}
}
