<?php
namespace Opencart\Catalog\Controller\Common;
/**
 * Class Menu
 *
 * Can be called from $this->load->controller('common/menu');
 *
 * @package Opencart\Catalog\Controller\Common
 */
class Menu extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return string
	 */
	public function index(): string {
		$this->load->language('common/menu');

		$cache_key = 'catalog.menu.' . (int)$this->config->get('config_language_id') . '.' . (int)$this->config->get('config_store_id');
		$categories_cache = $this->cache->get($cache_key);

		if (!empty($categories_cache)) {
			$data['categories'] = $categories_cache;
		} else {
			$this->load->model('tool/image');

			$language_id = (int)$this->config->get('config_language_id');
			$store_id = (int)$this->config->get('config_store_id');
			$lang_param = 'language=' . $this->config->get('config_language');

			// One single query to fetch the entire category hierarchy
			$sql = "SELECT c.category_id, c.parent_id, c.image, cd.name, c.sort_order
			        FROM `" . DB_PREFIX . "category` c
			        LEFT JOIN `" . DB_PREFIX . "category_description` cd ON (c.category_id = cd.category_id)
			        LEFT JOIN `" . DB_PREFIX . "category_to_store` c2s ON (c.category_id = c2s.category_id)
			        WHERE c.status = '1' AND cd.language_id = '" . $language_id . "' AND c2s.store_id = '" . $store_id . "'
			        ORDER BY c.parent_id ASC, c.sort_order ASC, LCASE(cd.name) ASC";
			$query = $this->db->query($sql);

			$by_parent = [];
			foreach ($query->rows as $row) {
				$by_parent[(int)$row['parent_id']][] = $row;
			}

			$data['categories'] = [];
			$parents = $by_parent[0] ?? [];

			foreach ($parents as $parent) {
				$parent_id = (int)$parent['category_id'];

				// Level 1 category image (64x64 for crisp 32x32 @2x display)
				$p_image = '';
				$has_p_image = false;
				if (!empty($parent['image']) && is_file(DIR_IMAGE . html_entity_decode($parent['image'], ENT_QUOTES, 'UTF-8'))) {
					try {
						$p_image = $this->model_tool_image->resize($parent['image'], 64, 64);
						$has_p_image = !empty($p_image);
					} catch (\Throwable $e) {
						$has_p_image = false;
					}
				}

				$subcategories_data = [];
				$subcategories = $by_parent[$parent_id] ?? [];

				foreach ($subcategories as $sub) {
					$sub_id = (int)$sub['category_id'];

					// Level 2 subcategory image (96x96 for crisp 48x48 @2x display)
					$sub_image = '';
					$has_sub_image = false;
					if (!empty($sub['image']) && is_file(DIR_IMAGE . html_entity_decode($sub['image'], ENT_QUOTES, 'UTF-8'))) {
						try {
							$sub_image = $this->model_tool_image->resize($sub['image'], 96, 96);
							$has_sub_image = !empty($sub_image);
						} catch (\Throwable $e) {
							$has_sub_image = false;
						}
					}

					// Level 3 grandchildren
					$grandchildren_data = [];
					$grandchildren = $by_parent[$sub_id] ?? [];

					foreach ($grandchildren as $grand) {
						$grand_id = (int)$grand['category_id'];
						$grandchildren_data[] = [
							'category_id' => $grand_id,
							'name'        => $grand['name'],
							'href'        => $this->url->link('product/category', $lang_param . '&path=' . $parent_id . '_' . $sub_id . '_' . $grand_id)
						];
					}

					$subcategories_data[] = [
						'category_id' => $sub_id,
						'name'        => $sub['name'],
						'thumb'       => $sub_image,
						'has_image'   => $has_sub_image,
						'initial'     => mb_strtoupper(mb_substr($sub['name'], 0, 1, 'UTF-8')),
						'children'    => $grandchildren_data,
						'href'        => $this->url->link('product/category', $lang_param . '&path=' . $parent_id . '_' . $sub_id)
					];
				}

				$data['categories'][] = [
					'category_id' => $parent_id,
					'name'        => $parent['name'],
					'thumb'       => $p_image,
					'has_image'   => $has_p_image,
					'initial'     => mb_strtoupper(mb_substr($parent['name'], 0, 1, 'UTF-8')),
					'children'    => $subcategories_data,
					'href'        => $this->url->link('product/category', $lang_param . '&path=' . $parent_id)
				];
			}

			$this->cache->set($cache_key, $data['categories']);
		}

		$lang_param = 'language=' . $this->config->get('config_language');

		$data['marketplace']     = $this->url->link('extension/poolbuy/pool', $lang_param);
		$data['pools_active']    = $this->url->link('extension/poolbuy/pool', $lang_param . '&filter_status=active');
		$data['account']         = $this->url->link('extension/poolbuy/account', $lang_param);
		$data['order']           = $this->url->link('account/order', $lang_param);
		$data['lang']            = $this->config->get('config_language');
		$data['rfq_action']      = $this->url->link('common/home', $lang_param) . '#pb-rfq-card';
		$data['how_it_works']    = $this->url->link('common/home', $lang_param) . '#how-it-works';
		$data['seller_register'] = $this->url->link('extension/poolbuy/seller.register', $lang_param);
		$data['seller_form']     = $this->url->link('extension/poolbuy/seller.form', $lang_param);
		$data['seller_product']  = $this->url->link('extension/poolbuy/seller_product', $lang_param);
		$data['seller_order']    = $this->url->link('extension/poolbuy/seller_order', $lang_param);
		$data['contact']         = $this->url->link('information/contact', $lang_param);
		$data['categories_all']  = $this->url->link('product/category', $lang_param);
		$data['logged']          = $this->customer->isLogged();

		$data['poolbuy_seller'] = '';
		if ($this->config->get('module_poolbuy_status') && $this->customer->isLogged() && is_file(DIR_EXTENSION . 'poolbuy/catalog/model/poolbuy/seller.php')) {
			$this->load->model('extension/poolbuy/poolbuy/seller');
			if ($this->model_extension_poolbuy_poolbuy_seller->getSellerByCustomerId((int)$this->customer->getId())) {
				$data['poolbuy_seller'] = $this->url->link('extension/poolbuy/seller', $lang_param);
			}
		}

		return $this->load->view('common/menu', $data);
	}
}
