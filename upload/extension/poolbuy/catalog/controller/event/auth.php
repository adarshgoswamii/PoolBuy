<?php
namespace Opencart\Catalog\Controller\Extension\Poolbuy\Event;

/**
 * Class Auth
 *
 * Event listener hooked into OpenCart 4's event engine:
 * - Redirects authenticated customers away from login/register/forgotten
 * - Enriches view data with Indian zones, live pool card, and platform stats
 *
 * @package Opencart\Catalog\Controller\Extension\Poolbuy\Event
 */
class Auth extends \Opencart\System\Engine\Controller {
	/**
	 * Trigger: catalog/controller/account/login/before
	 *
	 * @param string                   $route
	 * @param array<int|string, mixed> $args
	 */
	public function beforeLogin(string &$route, array &$args): void {
		if ($this->customer->isLogged()) {
			$token = isset($this->session->data['customer_token']) ? '&customer_token=' . $this->session->data['customer_token'] : '';
			$this->response->redirect($this->url->link('account/account', 'language=' . $this->config->get('config_language') . $token, true));
		}

		// Dynamically register view event for account/login so it receives live pool, stats, and zones
		$this->event->register('view/account/login/before', new \Opencart\System\Engine\Action('extension/poolbuy/event/auth.beforeRegisterView'));
	}

	/**
	 * Trigger: catalog/controller/account/register/before
	 *
	 * @param string                   $route
	 * @param array<int|string, mixed> $args
	 */
	public function beforeRegister(string &$route, array &$args): void {
		if ($this->customer->isLogged()) {
			$token = isset($this->session->data['customer_token']) ? '&customer_token=' . $this->session->data['customer_token'] : '';
			$this->response->redirect($this->url->link('account/account', 'language=' . $this->config->get('config_language') . $token, true));
		}

		// Dynamically register view event for account/register so it receives live pool, stats, and zones
		$this->event->register('view/account/register/before', new \Opencart\System\Engine\Action('extension/poolbuy/event/auth.beforeRegisterView'));
	}

	/**
	 * Trigger: catalog/controller/account/forgotten/before
	 *
	 * @param string                   $route
	 * @param array<int|string, mixed> $args
	 */
	public function beforeForgotten(string &$route, array &$args): void {
		if ($this->customer->isLogged()) {
			$token = isset($this->session->data['customer_token']) ? '&customer_token=' . $this->session->data['customer_token'] : '';
			$this->response->redirect($this->url->link('account/account', 'language=' . $this->config->get('config_language') . $token, true));
		}

		// Dynamically register view event for account/forgotten
		$this->event->register('view/account/forgotten/before', new \Opencart\System\Engine\Action('extension/poolbuy/event/auth.beforeRegisterView'));
	}

	/**
	 * Trigger: view/account/register/before (and registered for login and forgotten)
	 *
	 * @param string                   $route
	 * @param array<int|string, mixed> $data
	 */
	public function beforeRegisterView(string &$route, array &$data): void {
		$this->load->language('extension/poolbuy/auth');

		// Populate Indian zones for country 99
		$zoneQuery = $this->db->query("SELECT z.zone_id, zd.name, z.code FROM `" . DB_PREFIX . "zone` z JOIN `" . DB_PREFIX . "zone_description` zd ON z.zone_id = zd.zone_id WHERE z.country_id = 99 AND z.status = 1 ORDER BY zd.name ASC");
		$data['india_zones'] = $zoneQuery->rows;

		// Fetch Business Type custom field values (custom_field_id = 30)
		$cfvQuery = $this->db->query("SELECT cfv.custom_field_value_id, cfvd.name FROM `" . DB_PREFIX . "custom_field_value` cfv JOIN `" . DB_PREFIX . "custom_field_value_description` cfvd ON cfv.custom_field_value_id = cfvd.custom_field_value_id WHERE cfv.custom_field_id = 30 ORDER BY cfv.sort_order ASC, cfvd.name ASC");
		$data['business_types'] = $cfvQuery->rows;

		// Fetch Live Pool card data
		$this->load->controller('extension/poolbuy/auth');
		$data['pb_live_pool'] = $this->load->controller('extension/poolbuy/auth.getLivePoolData');

		// Fetch Live Stats
		$data['pb_live_stats'] = $this->load->controller('extension/poolbuy/auth.getLiveStats');
	}

	/**
	 * Trigger: view/account/account/before
	 *
	 * @param string                   $route
	 * @param array<int|string, mixed> $data
	 */
	public function beforeAccountView(string &$route, array &$data): void {
		// Enriches account dashboard
	}
}
