<?php
namespace Opencart\Admin\Controller\Extension\Poolbuy\Event;

/**
 * Class Product
 *
 * PoolBuy Event Handler for Admin Product creation & editing.
 * Guarantees every product created or modified in OpenCart has an active pool.
 *
 * @package Opencart\Admin\Controller\Extension\Poolbuy\Event
 */
class Product extends \Opencart\System\Engine\Controller {
	/**
	 * Auto-create or ensure active pool on product add/edit
	 *
	 * @param string            $route
	 * @param array<int, mixed> $args
	 * @param mixed             $output
	 *
	 * @return void
	 */
	public function autoCreatePool(string &$route, array &$args, mixed &$output): void {
		$product_id = 0;

		if (str_contains($route, 'addProduct') && is_numeric($output)) {
			$product_id = (int)$output;
		} elseif (str_contains($route, 'editProduct') && isset($args[0]) && is_numeric($args[0])) {
			$product_id = (int)$args[0];
		}

		if ($product_id <= 0) {
			return;
		}

		if (!$this->config->get('module_poolbuy_status')) {
			return;
		}
		require_once DIR_EXTENSION . 'poolbuy/system/library/default_pool.php';
		\Opencart\System\Library\Extension\Poolbuy\DefaultPool::ensure(
			$this->db,
			$product_id,
			(int)$this->config->get('config_language_id')
		);
	}
}
