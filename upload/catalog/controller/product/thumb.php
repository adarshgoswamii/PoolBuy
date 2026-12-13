<?php
namespace Opencart\Catalog\Controller\Product;

use Opencart\System\Library\Extension\Poolbuy\PoolPresenter;
use Opencart\System\Library\Extension\Poolbuy\PricingService;

/**
 * Class Thumb
 *
 * PoolBuy B2B Product Thumbnail Controller.
 * Restores the primary "Join Pool" group-buying action on product cards.
 * Uses a single-query batch lookup per page load (zero N+1 queries).
 *
 * @package Opencart\Catalog\Controller\Product
 */
class Thumb extends \Opencart\System\Engine\Controller {
	/**
	 * @var array<int|string, array<string, mixed>>|null
	 */
	private static ?array $all_pools_by_product = null;

	/**
	 * @param array<string, mixed> $data
	 */
	public function index(array $data): string {
		$this->load->language('product/thumb');

		// Preload batch pool data & GST rates once per page load
		if ($this->config->get('module_poolbuy_status')) {
			$this->load->model('extension/poolbuy/poolbuy/pool');
			PricingService::primeProductTaxClasses($this->db);

			if (self::$all_pools_by_product === null) {
				$sql = "SELECT p.*, s.`gst_verified`, s.`name` AS `seller_name`, s.`location` AS `seller_location`
				        FROM `" . DB_PREFIX . "poolbuy_pool` p
				        LEFT JOIN `" . DB_PREFIX . "poolbuy_seller` s ON (p.`seller_id` = s.`seller_id`)
				        WHERE p.`status` IN ('active', 'reached', 'closed', 'fulfilled', 'expired')
				        ORDER BY FIELD(p.`status`, 'active', 'reached', 'closed', 'fulfilled', 'expired'), p.`pool_id` DESC";
				$query = $this->db->query($sql);

				self::$all_pools_by_product = [];
				$pool_ids = [];

				foreach ($query->rows as $row) {
					$pid = (int)$row['product_id'];
					// Retain the active/open or latest pool for this product
					if (!isset(self::$all_pools_by_product[$pid])) {
						self::$all_pools_by_product[$pid] = $row;
						$pool_ids[] = (int)$row['pool_id'];
					}
				}

				if ($pool_ids) {
					$this->model_extension_poolbuy_poolbuy_pool->primeTiers($pool_ids);
				}
			}

			$product_id = (int)($data['product_id'] ?? 0);
			$language = (string)$this->config->get('config_language');
			$symbol = (string)$this->config->get('module_poolbuy_currency_symbol');

			$data['gst_rate'] = PricingService::getProductGstRate($product_id, $this->db);

			if ($product_id > 0 && isset(self::$all_pools_by_product[$product_id])) {
				$raw_pool = self::$all_pools_by_product[$product_id];
				$tiers = $this->model_extension_poolbuy_poolbuy_pool->getTiers((int)$raw_pool['pool_id']);
				$pool_view = PoolPresenter::present($raw_pool, $tiers, ['symbol' => $symbol]);

				$pool_view['join'] = $this->url->link('extension/poolbuy/join', 'language=' . $language . '&pool_id=' . $pool_view['pool_id']);
				$pool_view['buy_all'] = $this->url->link('extension/poolbuy/join', 'language=' . $language . '&pool_id=' . $pool_view['pool_id'] . '&quantity=' . $pool_view['remaining']);
				$pool_view['progress_modifier'] = PoolPresenter::progressModifier($pool_view);
				$pool_view['hint'] = PoolPresenter::hint($pool_view);

				$data['pool'] = $pool_view;
			} else {
				$data['pool'] = null;
			}
		} else {
			$data['pool'] = null;
			$data['gst_rate'] = 18.0;
		}

		$data['cart'] = $this->url->link('common/cart.info', 'language=' . $this->config->get('config_language'));
		$data['cart_add'] = $this->url->link('checkout/cart.add', 'language=' . $this->config->get('config_language'));
		$data['wishlist_add'] = $this->url->link('account/wishlist.add', 'language=' . $this->config->get('config_language'));
		$data['compare_add'] = $this->url->link('product/compare.add', 'language=' . $this->config->get('config_language'));
		$data['contact'] = $this->url->link('information/contact', 'language=' . $this->config->get('config_language'));

		$data['review_status'] = (int)$this->config->get('config_review_status');

		return $this->load->view('product/thumb', $data);
	}
}
