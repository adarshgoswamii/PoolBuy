<?php
namespace Opencart\Catalog\Controller\Extension\Poolbuy\Poolbuy;

use Opencart\System\Library\Extension\Poolbuy\PoolPresenter;
use Opencart\System\Library\Extension\Poolbuy\PricingService;

/**
 * Class Landing
 *
 * Renders the PoolBuy marketing landing page. Called by common/home when the
 * extension is enabled, and returns a rendered fragment rather than a full
 * response so it composes with OpenCart's layout modules.
 *
 * @package Opencart\Catalog\Controller\Extension\Poolbuy\Poolbuy
 */
class Landing extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return string rendered landing markup
	 */
	public function index(): string {
		$this->load->language('extension/poolbuy/poolbuy/landing');

		$this->load->model('extension/poolbuy/poolbuy/pool');
		$this->load->model('tool/image');

		$symbol = (string)$this->config->get('module_poolbuy_currency_symbol');

		$data['marketplace'] = $this->url->link('extension/poolbuy/pool', 'language=' . $this->config->get('config_language'));
		$data['register'] = $this->url->link('account/register', 'language=' . $this->config->get('config_language'));
		$data['contact'] = $this->url->link('information/contact', 'language=' . $this->config->get('config_language'));
		$data['categories_all'] = $this->url->link('product/category', 'language=' . $this->config->get('config_language'));
		$data['rfq_action'] = $this->url->link('extension/poolbuy/rfq.submit', 'language=' . $this->config->get('config_language'));
		$data['is_logged'] = $this->customer->isLogged();
		$data['customer_name'] = $this->customer->isLogged() ? trim($this->customer->getFirstName() . ' ' . $this->customer->getLastName()) : '';
		$data['customer_email'] = $this->customer->isLogged() ? $this->customer->getEmail() : '';
		$data['customer_telephone'] = $this->customer->isLogged() ? $this->customer->getTelephone() : '';

		// ---- Hero: Auto-rotating Carousel of Trending Open Pools (cached for ~10 minutes)
		$cache_lang = (int)$this->config->get('config_language_id');
		$cache_curr = (string)($this->session->data['currency'] ?? $this->config->get('config_currency'));
		$trending_cache_key = 'poolbuy.landing.trending_pools.' . $cache_lang . '.' . $cache_curr;

		$trending_cached = $this->cache->get($trending_cache_key);

		if (!empty($trending_cached)) {
			$data['trending_pools'] = $trending_cached;
		} else {
			$raw_trending = $this->model_extension_poolbuy_poolbuy_pool->getTrendingPools(8);
			$data['trending_pools'] = [];

			if ($raw_trending) {
				$pool_ids = array_map('intval', array_column($raw_trending, 'pool_id'));
				$this->model_extension_poolbuy_poolbuy_pool->primeTiers($pool_ids);

				foreach ($raw_trending as $pool_row) {
					$tiers = $this->model_extension_poolbuy_poolbuy_pool->getTiers((int)$pool_row['pool_id']);
					$view = PoolPresenter::present($pool_row, $tiers, ['symbol' => $symbol]);

					$view['hint'] = PoolPresenter::hint($view);
					$view['progress_modifier'] = PoolPresenter::progressModifier($view);
					$view['href'] = $this->url->link('product/product', 'language=' . $this->config->get('config_language') . '&product_id=' . $view['product_id']);
					$view['thumb'] = $this->thumb((string)($pool_row['product_image'] ?? ''), 160, 160);

					$data['trending_pools'][] = $view;
				}
			}

			$this->cache->set($trending_cache_key, $data['trending_pools']);
		}

		// Keep $data['featured'] for backwards compatibility
		$data['featured'] = !empty($data['trending_pools']) ? $data['trending_pools'][0] : [];

		// ---- Headline statistics, from real counts
		$stats = $this->model_extension_poolbuy_poolbuy_pool->getMarketplaceStatistics();

		$data['stats'] = [
			'active_products' => $this->compact($stats['active_products']),
			'active_sellers'  => $this->compact($stats['active_sellers']),
			'active_pools'    => $this->compact($stats['active_pools']),
			'units_pooled'    => $this->compact($stats['units_pooled']),
			'active_buyers'   => $this->compact($stats['active_buyers'])
		];

		$data['has_pools'] = $stats['active_pools'] > 0;

		$data['search_action'] = $this->url->link('product/search', 'language=' . $this->config->get('config_language'));

		$cache_lang = (int)$this->config->get('config_language_id');
		$cache_curr = (string)$this->session->data['currency'];
		$cat_cache_key = 'poolbuy.landing.categories.' . $cache_lang;
		$trend_cache_key = 'poolbuy.landing.trending.' . $cache_lang . '.' . $cache_curr;

		$categories_cached = $this->cache->get($cat_cache_key);

		if (!empty($categories_cached)) {
			$data['categories'] = $categories_cached;
		} else {
			// ---- All 12 Core B2B Wholesale Categories with Subcategories
			$this->load->model('catalog/category');
			$this->load->model('catalog/product');

			$data['categories'] = [];
			$parent_categories = $this->model_catalog_category->getCategories(0);

			foreach ($parent_categories as $cat) {
				$cat_id = (int)$cat['category_id'];
				$children = $this->model_catalog_category->getCategories($cat_id);

				$sub_list = [];
				foreach (array_slice($children, 0, 3) as $child) {
					$sub_list[] = [
						'name' => $child['name'],
						'href' => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $cat_id . '_' . $child['category_id'])
					];
				}

				$filter_data = [
					'filter_category_id'  => $cat_id,
					'filter_sub_category' => true
				];
				$prod_total = $this->model_catalog_product->getTotalProducts($filter_data);

				$img = !empty($cat['image']) ? $cat['image'] : 'catalog/poolbuy/cat_machinery.jpg';

				$data['categories'][] = [
					'category_id'   => $cat_id,
					'name'          => $cat['name'],
					'image'         => $this->thumb($img, 480, 360),
					'subcategories' => $sub_list,
					'product_total' => $prod_total,
					'href'          => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $cat_id)
				];
			}

			$this->cache->set($cat_cache_key, $data['categories']);
		}

		$trending_cached = $this->cache->get($trend_cache_key);

		if (!empty($trending_cached)) {
			$data['trending_products'] = $trending_cached;
		} else {
			if (!isset($this->model_catalog_product)) {
				$this->load->model('catalog/product');
			}

			// ---- 8 Trending Factory Wholesale Deals
			$data['trending_products'] = [];

			// Fetch products, prioritizing those with active pools so live buying pools are front and center
			$sql = "SELECT p.*, pd.`name` 
			        FROM `" . DB_PREFIX . "product` p 
			        LEFT JOIN `" . DB_PREFIX . "product_description` pd ON (p.`product_id` = pd.`product_id` AND pd.`language_id` = '" . (int)$this->config->get('config_language_id') . "')
			        LEFT JOIN `" . DB_PREFIX . "product_to_store` p2s ON (p.`product_id` = p2s.`product_id`) 
			        WHERE p.`status` = '1' AND p.`date_available` <= NOW() AND p2s.`store_id` = '" . (int)$this->config->get('config_store_id') . "'
			        ORDER BY (p.`image` <> '') DESC, (p.`product_id` IN (SELECT `product_id` FROM `" . DB_PREFIX . "poolbuy_pool` WHERE `status` = 'active' AND `date_end` > NOW())) DESC, p.`date_added` DESC 
			        LIMIT 8";
			$prod_query = $this->db->query($sql);
			$products = $prod_query->rows;

			$product_ids = array_column($products, 'product_id');
			$pools_by_pid = [];

			if ($product_ids) {
				$p_sql = "SELECT p.*, s.`name` AS `seller_name`, s.`location` AS `seller_location` 
				          FROM `" . DB_PREFIX . "poolbuy_pool` p 
				          LEFT JOIN `" . DB_PREFIX . "poolbuy_seller` s ON (p.`seller_id` = s.`seller_id`) 
				          WHERE p.`product_id` IN (" . implode(',', array_map('intval', $product_ids)) . ") 
				            AND p.`status` IN ('active', 'reached', 'closed', 'fulfilled', 'expired')
				          ORDER BY FIELD(p.`status`, 'active', 'reached', 'closed', 'fulfilled', 'expired'), p.`pool_id` DESC";
				$p_query = $this->db->query($p_sql);
				$pool_ids = [];
				foreach ($p_query->rows as $p_row) {
					$p_id = (int)$p_row['product_id'];
					if (!isset($pools_by_pid[$p_id])) {
						$pools_by_pid[$p_id] = $p_row;
						$pool_ids[] = (int)$p_row['pool_id'];
					}
				}
				if ($pool_ids) {
					$this->model_extension_poolbuy_poolbuy_pool->primeTiers($pool_ids);
				}
			}

			foreach ($products as $p) {
				$pid = (int)$p['product_id'];
				$img = !empty($p['image']) ? $p['image'] : 'placeholder.png';

				$discount_query = $this->db->query("SELECT * FROM `" . DB_PREFIX . "product_discount` WHERE `product_id` = '" . $pid . "' ORDER BY `quantity` ASC LIMIT 1");
				$tier_badge = '';
				if ($discount_query->num_rows) {
					$tier_qty = (int)$discount_query->row['quantity'];
					$tier_price = $this->currency->format((float)$discount_query->row['price'], $this->session->data['currency']);
					$tier_badge = 'Tier: ' . $tier_qty . '+ @ ' . $tier_price;
				}

				$pool_view = null;
				if (isset($pools_by_pid[$pid])) {
					$raw_pool = $pools_by_pid[$pid];
					$tiers = $this->model_extension_poolbuy_poolbuy_pool->getTiers((int)$raw_pool['pool_id']);
					$pool_view = PoolPresenter::present($raw_pool, $tiers, ['symbol' => $symbol]);
					$pool_view['join'] = $this->url->link('extension/poolbuy/join', 'language=' . $this->config->get('config_language') . '&pool_id=' . $pool_view['pool_id']);
					$pool_view['progress_modifier'] = PoolPresenter::progressModifier($pool_view);
					$pool_view['hint'] = PoolPresenter::hint($pool_view);
				}

				$gst_rate = PricingService::getProductGstRate($pid, $this->db);

				$data['trending_products'][] = [
					'product_id' => $pid,
					'name'       => $p['name'],
					'thumb'      => $this->thumb($img, 360, 360),
					'price'      => $this->currency->format((float)$p['price'], $this->session->data['currency']),
					'minimum'    => max(1, (int)$p['minimum']),
					'gst_rate'   => $gst_rate,
					'tier_badge' => $tier_badge,
					'pool'       => $pool_view,
					'href'       => $this->url->link('product/product', 'language=' . $this->config->get('config_language') . '&product_id=' . $pid)
				];
			}

			$this->cache->set($trend_cache_key, $data['trending_products']);
		}

		// ---- How it works. Icons are FontAwesome equivalents of the design's
		// Material Symbols, since FontAwesome already ships with OpenCart.
		$data['steps'] = [
			['icon' => 'fa-solid fa-file-arrow-up', 'title' => $this->language->get('text_step_1_title'), 'body' => $this->language->get('text_step_1_body')],
			['icon' => 'fa-solid fa-user-plus',     'title' => $this->language->get('text_step_2_title'), 'body' => $this->language->get('text_step_2_body')],
			['icon' => 'fa-solid fa-circle-check',  'title' => $this->language->get('text_step_3_title'), 'body' => $this->language->get('text_step_3_body')],
			['icon' => 'fa-solid fa-truck',         'title' => $this->language->get('text_step_4_title'), 'body' => $this->language->get('text_step_4_body')]
		];

		return $this->load->view('extension/poolbuy/poolbuy/landing', $data);
	}

	/**
	 * Thumb
	 *
	 * Resizes an image, falling back to OpenCart's placeholder when the file is
	 * missing so a broken path never renders as a broken image.
	 *
	 * @param string $image
	 * @param int    $width
	 * @param int    $height
	 *
	 * @return string
	 */
	private function thumb(string $image, int $width, int $height): string {
		$decoded = html_entity_decode($image, ENT_QUOTES, 'UTF-8');

		if ($image !== '' && is_file(DIR_IMAGE . $decoded)) {
			return $this->model_tool_image->resize($decoded, $width, $height);
		}

		return $this->model_tool_image->resize('placeholder.png', $width, $height);
	}

	/**
	 * Compact
	 *
	 * Renders large counts as 1.2K / 3.4M so the stats band stays legible.
	 *
	 * @param int $value
	 *
	 * @return string
	 */
	private function compact(int $value): string {
		if ($value >= 1000000) {
			return rtrim(rtrim(number_format($value / 1000000, 1), '0'), '.') . 'M';
		}

		if ($value >= 1000) {
			return rtrim(rtrim(number_format($value / 1000, 1), '0'), '.') . 'K';
		}

		return (string)$value;
	}
}
