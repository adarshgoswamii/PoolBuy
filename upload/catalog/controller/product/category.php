<?php
namespace Opencart\Catalog\Controller\Product;

/**
 * Class Category
 *
 * PoolBuy Category Controller with B2B Disjunctive Faceting,
 * High-Performance Single-Pass Product Lookup, Real Stats, and Subcategory Chips.
 *
 * @package Opencart\Catalog\Controller\Product
 */
class Category extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return \Opencart\System\Engine\Action|null
	 */
	public function index(): ?\Opencart\System\Engine\Action {
		$this->load->language('product/category');

		if (isset($this->request->get['path'])) {
			$path = (string)$this->request->get['path'];
		} else {
			$path = '';
		}

		if (isset($this->request->get['filter'])) {
			$filter = $this->request->get['filter'];
		} else {
			$filter = '';
		}

		if (isset($this->request->get['sort'])) {
			$sort = $this->request->get['sort'];
		} else {
			$sort = 'p.sort_order';
		}

		if (isset($this->request->get['order'])) {
			$order = $this->request->get['order'];
		} else {
			$order = 'ASC';
		}

		if (isset($this->request->get['page'])) {
			$page = (int)$this->request->get['page'];
		} else {
			$page = 1;
		}

		if (isset($this->request->get['limit']) && (int)$this->request->get['limit']) {
			$limit = (int)$this->request->get['limit'];
		} else {
			$limit = (int)$this->config->get('config_pagination') ?: 15;
		}

		// Category
		$parts = explode('_', $path);
		$category_id = (int)array_pop($parts);

		if ($category_id == 0) {
			return $this->all();
		}

		$this->load->model('catalog/category');
		$category_info = $this->model_catalog_category->getCategory($category_id);

		if ($category_info) {
			// Load PoolBuy Services
			if (is_file(DIR_EXTENSION . 'poolbuy/system/library/pricing_service.php')) {
				require_once DIR_EXTENSION . 'poolbuy/system/library/pricing_service.php';
			}
			if (is_file(DIR_EXTENSION . 'poolbuy/system/library/category_filter_service.php')) {
				require_once DIR_EXTENSION . 'poolbuy/system/library/category_filter_service.php';
			}

			// Load Scoped Category Assets
			$this->document->addStyle('catalog/view/stylesheet/pb-category-filter.css?v=20261026');
			$this->document->addScript('catalog/view/javascript/pb-category-filter.js?v=20261026', 'footer');

			$this->document->setTitle($category_info['meta_title'] ?: $category_info['name']);
			$this->document->setDescription($category_info['meta_description']);
			$this->document->setKeywords($category_info['meta_keyword']);

			// Breadcrumbs
			$data['breadcrumbs'] = [];
			$data['breadcrumbs'][] = [
				'text' => $this->language->get('text_home'),
				'href' => $this->url->link('common/home', 'language=' . $this->config->get('config_language'))
			];

			$path_accum = '';
			foreach ($parts as $path_id) {
				if (!$path_accum) {
					$path_accum = (int)$path_id;
				} else {
					$path_accum .= '_' . (int)$path_id;
				}

				$parent_info = $this->model_catalog_category->getCategory((int)$path_id);
				if ($parent_info) {
					$data['breadcrumbs'][] = [
						'text' => $parent_info['name'],
						'href' => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path_accum)
					];
				}
			}

			// Current category breadcrumb
			$data['breadcrumbs'][] = [
				'text' => $category_info['name'],
				'href' => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path)
			];

			$data['heading_title'] = $category_info['name'];
			$data['text_compare'] = sprintf($this->language->get('text_compare'), isset($this->session->data['compare']) ? count($this->session->data['compare']) : 0);
			$data['compare'] = $this->url->link('product/compare', 'language=' . $this->config->get('config_language'));

			// Register scoped modern Category Header Card stylesheet
			$this->document->addStyle('catalog/view/stylesheet/pb-cathead.css?v=20261026');

			// Category Header Image: 240x240 for 2x HiDPI display on 120x120px thumbnail
			$this->load->model('tool/image');
			if (!empty($category_info['image']) && is_file(DIR_IMAGE . html_entity_decode($category_info['image'], ENT_QUOTES, 'UTF-8'))) {
				$data['image'] = $this->model_tool_image->resize($category_info['image'], 240, 240);
			} else {
				$data['image'] = '';
			}
			$data['category_initial'] = !empty($category_info['name']) ? mb_strtoupper(mb_substr(trim($category_info['name']), 0, 1, 'UTF-8'), 'UTF-8') : 'P';
			$data['description'] = trim(html_entity_decode((string)$category_info['description'], ENT_QUOTES, 'UTF-8'));

			// Fast Batch Lookup of all Category Candidate Products
			$store_id = (int)$this->config->get('config_store_id');
			$language_id = (int)$this->config->get('config_language_id');
			$candidates = \Opencart\System\Library\Extension\Poolbuy\CategoryFilterService::getCategoryCandidateProducts($this->db, $category_id, $store_id, $language_id);

			// Parse Filter Query Parameters
			$filter_params = [
				'pb_status'    => isset($this->request->get['pb_status']) ? trim((string)$this->request->get['pb_status']) : '',
				'pb_price_min' => isset($this->request->get['pb_price_min']) && is_numeric($this->request->get['pb_price_min']) ? (float)$this->request->get['pb_price_min'] : null,
				'pb_price_max' => isset($this->request->get['pb_price_max']) && is_numeric($this->request->get['pb_price_max']) ? (float)$this->request->get['pb_price_max'] : null,
				'pb_moq'       => isset($this->request->get['pb_moq']) && is_numeric($this->request->get['pb_moq']) ? (int)$this->request->get['pb_moq'] : null,
				'pb_save'      => isset($this->request->get['pb_save']) && is_numeric($this->request->get['pb_save']) ? (int)$this->request->get['pb_save'] : null,
				'pb_state'     => isset($this->request->get['pb_state']) ? trim((string)$this->request->get['pb_state']) : '',
				'pb_gst'       => isset($this->request->get['pb_gst']) ? trim((string)$this->request->get['pb_gst']) : '',
				'pb_lead'      => isset($this->request->get['pb_lead']) ? trim((string)$this->request->get['pb_lead']) : '',
				'pb_attr'      => isset($this->request->get['pb_attr']) && is_array($this->request->get['pb_attr']) ? $this->request->get['pb_attr'] : []
			];

			$filter_result = \Opencart\System\Library\Extension\Poolbuy\CategoryFilterService::processCategoryFilters($candidates, $filter_params, $this->db, $language_id);

			// Sorting Option
			$pb_sort = isset($this->request->get['pb_sort']) ? (string)$this->request->get['pb_sort'] : ($sort . '-' . $order);
			$valid_sorts = ['p.sort_order-ASC', 'closing_soon', 'most_filled', 'savings_desc', 'p.price-ASC', 'p.price-DESC', 'moq_asc', 'pd.name-ASC', 'pd.name-DESC'];
			if (!in_array($pb_sort, $valid_sorts, true)) {
				$pb_sort = 'p.sort_order-ASC';
			}

			// Sort Matching Product IDs Deterministically
			$sorted_ids = \Opencart\System\Library\Extension\Poolbuy\CategoryFilterService::sortProductIds($candidates, $filter_result['product_ids'], $pb_sort);
			$product_total = count($sorted_ids);

			// Pagination Slice
			$offset = max(0, ($page - 1) * $limit);
			$page_product_ids = array_slice($sorted_ids, $offset, $limit);

			// Subcategory Chips Row (Children if Parent, or Siblings if Leaf)
			$data['subcategory_chips'] = [];
			$child_categories = $this->model_catalog_category->getCategories($category_id);

			if (!empty($child_categories)) {
				// Parent/Mid-level: Show "All [Category Name]" + Children
				$data['subcategory_chips'][] = [
					'name'      => 'All ' . $category_info['name'],
					'count'     => count($candidates),
					'href'      => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path),
					'is_active' => true
				];

				$child_ids = array_column($child_categories, 'category_id');
				$cCounts = [];
				if (!empty($child_ids)) {
					$cq = $this->db->query("
						SELECT category_id, COUNT(DISTINCT product_id) as total 
						FROM `" . DB_PREFIX . "product_to_category` 
						WHERE category_id IN (" . implode(',', array_map('intval', $child_ids)) . ") 
						GROUP BY category_id
					");
					foreach ($cq->rows as $r) {
						$cCounts[(int)$r['category_id']] = (int)$r['total'];
					}
				}

				foreach ($child_categories as $child) {
					$cid = (int)$child['category_id'];
					$cnt = $cCounts[$cid] ?? 0;
					$data['subcategory_chips'][] = [
						'name'      => $child['name'],
						'count'     => $cnt,
						'href'      => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path . '_' . $cid),
						'is_active' => false
					];
				}
			} else {
				// Leaf Category: Show "All [Parent Name]" + Siblings
				$parent_id = (int)$category_info['parent_id'];
				if ($parent_id > 0) {
					$parent_info = $this->model_catalog_category->getCategory($parent_id);
					$siblings = $this->model_catalog_category->getCategories($parent_id);
					$parent_path_str = !empty($parts) ? implode('_', $parts) : (string)$parent_id;

					$sib_ids = array_column($siblings, 'category_id');
					$sCounts = [];
					if (!empty($sib_ids)) {
						$sq = $this->db->query("
							SELECT category_id, COUNT(DISTINCT product_id) as total 
							FROM `" . DB_PREFIX . "product_to_category` 
							WHERE category_id IN (" . implode(',', array_map('intval', $sib_ids)) . ") 
							GROUP BY category_id
						");
						foreach ($sq->rows as $r) {
							$sCounts[(int)$r['category_id']] = (int)$r['total'];
						}
					}

					if ($parent_info) {
						$pq = $this->db->query("
							SELECT COUNT(DISTINCT product_id) as total 
							FROM `" . DB_PREFIX . "product_to_category` 
							WHERE category_id = '" . (int)$parent_id . "'
						");
						$parent_total = (int)($pq->row['total'] ?? 0);

						$data['subcategory_chips'][] = [
							'name'      => 'All ' . $parent_info['name'],
							'count'     => $parent_total,
							'href'      => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $parent_path_str),
							'is_active' => false
						];
					}

					foreach ($siblings as $sib) {
						$sid = (int)$sib['category_id'];
						$is_curr = ($sid === $category_id);
						$cnt = $sCounts[$sid] ?? 0;
						$sib_path = $parent_path_str ? ($parent_path_str . '_' . $sid) : (string)$sid;
						$data['subcategory_chips'][] = [
							'name'      => $sib['name'],
							'count'     => $cnt,
							'href'      => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $sib_path),
							'is_active' => $is_curr
						];
					}
				}
			}
			$data['categories'] = $data['subcategory_chips'];

			// Build Filter Query String (preserves active filters across sorts, limits, pagination)
			$filter_query = '';
			if (!empty($filter_params['pb_status'])) {
				$filter_query .= '&pb_status=' . urlencode($filter_params['pb_status']);
			}
			if ($filter_params['pb_price_min'] !== null) {
				$filter_query .= '&pb_price_min=' . urlencode((string)$filter_params['pb_price_min']);
			}
			if ($filter_params['pb_price_max'] !== null) {
				$filter_query .= '&pb_price_max=' . urlencode((string)$filter_params['pb_price_max']);
			}
			if ($filter_params['pb_moq'] !== null) {
				$filter_query .= '&pb_moq=' . urlencode((string)$filter_params['pb_moq']);
			}
			if ($filter_params['pb_save'] !== null) {
				$filter_query .= '&pb_save=' . urlencode((string)$filter_params['pb_save']);
			}
			if (!empty($filter_params['pb_state'])) {
				$filter_query .= '&pb_state=' . urlencode($filter_params['pb_state']);
			}
			if (!empty($filter_params['pb_gst'])) {
				$filter_query .= '&pb_gst=' . urlencode($filter_params['pb_gst']);
			}
			if (!empty($filter_params['pb_lead'])) {
				$filter_query .= '&pb_lead=' . urlencode($filter_params['pb_lead']);
			}
			if (!empty($filter_params['pb_attr'])) {
				foreach ($filter_params['pb_attr'] as $aid => $avals) {
					if (is_array($avals)) {
						foreach ($avals as $av) {
							$filter_query .= '&pb_attr[' . (int)$aid . '][]=' . urlencode((string)$av);
						}
					}
				}
			}

			// Render Product Cards for the current page
			$this->load->model('catalog/product');
			$data['products'] = [];

			foreach ($page_product_ids as $pid) {
				$result = $this->model_catalog_product->getProduct($pid);
				if (!$result) {
					continue;
				}

				$desc_snippet = trim(strip_tags(html_entity_decode($result['description'], ENT_QUOTES, 'UTF-8')));
				if (oc_strlen($desc_snippet) > $this->config->get('config_product_description_length')) {
					$desc_snippet = oc_substr($desc_snippet, 0, $this->config->get('config_product_description_length')) . '..';
				}

				if ($result['image'] && is_file(DIR_IMAGE . html_entity_decode($result['image'], ENT_QUOTES, 'UTF-8'))) {
					$img_file = $result['image'];
				} else {
					$img_file = 'placeholder.png';
				}

				if ($this->customer->isLogged() || !$this->config->get('config_customer_price')) {
					$price = $this->currency->format($this->tax->calculate($result['price'], $result['tax_class_id'], $this->config->get('config_tax')), $this->session->data['currency']);
				} else {
					$price = false;
				}

				if ((float)$result['special']) {
					$special = $this->currency->format($this->tax->calculate($result['special'], $result['tax_class_id'], $this->config->get('config_tax')), $this->session->data['currency']);
				} else {
					$special = false;
				}

				if ($this->config->get('config_tax')) {
					$tax = $this->currency->format((float)$result['special'] ? $result['special'] : $result['price'], $this->session->data['currency']);
				} else {
					$tax = false;
				}

				$product_data = [
					'description' => $desc_snippet,
					'thumb'       => $this->model_tool_image->resize($img_file, $this->config->get('config_image_product_width'), $this->config->get('config_image_product_height')),
					'price'       => $price,
					'special'     => $special,
					'tax'         => $tax,
					'minimum'     => $result['minimum'] > 0 ? $result['minimum'] : 1,
					'href'        => $this->url->link('product/product', 'language=' . $this->config->get('config_language') . '&product_id=' . $result['product_id'] . '&path=' . $path)
				] + $result;

				$data['products'][] = $this->load->controller('product/thumb', $product_data);
			}

			// Sort Options Dropdown
			$sort_defs = [
				'p.sort_order-ASC' => $this->language->get('text_default'),
				'closing_soon'     => 'Closing Soonest',
				'most_filled'      => 'Most Filled',
				'savings_desc'     => 'Highest Savings %',
				'p.price-ASC'      => $this->language->get('text_price_asc'),
				'p.price-DESC'     => $this->language->get('text_price_desc'),
				'moq_asc'          => 'MOQ: Low to High',
				'pd.name-ASC'      => $this->language->get('text_name_asc'),
				'pd.name-DESC'     => $this->language->get('text_name_desc'),
			];

			$data['sorts'] = [];
			foreach ($sort_defs as $val => $label) {
				$data['sorts'][] = [
					'text'  => $label,
					'value' => $val,
					'href'  => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path . $filter_query . '&pb_sort=' . $val . '&limit=' . $limit)
				];
			}

			// Limit Options Dropdown
			$data['limits'] = [];
			$limit_values = array_unique([$this->config->get('config_pagination'), 15, 25, 50]);
			sort($limit_values);
			foreach ($limit_values as $val) {
				$data['limits'][] = [
					'text'  => $val,
					'value' => $val,
					'href'  => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path . $filter_query . '&pb_sort=' . $pb_sort . '&limit=' . $val)
				];
			}

			// Pagination
			$data['pagination'] = $this->load->controller('common/pagination', [
				'total' => $product_total,
				'page'  => $page,
				'limit' => $limit,
				'url'   => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path . $filter_query . '&pb_sort=' . $pb_sort . '&limit=' . $limit . '&page={page}')
			]);

			$data['results'] = sprintf(
				$this->language->get('text_pagination'),
				($product_total) ? (($page - 1) * $limit) + 1 : 0,
				((($page - 1) * $limit) > ($product_total - $limit)) ? $product_total : ((($page - 1) * $limit) + $limit),
				$product_total,
				ceil($product_total / $limit)
			);

			// SEO Links
			if ($page == 1) {
				$this->document->addLink($this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path), 'canonical');
			} else {
				$this->document->addLink($this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path . '&page=' . $page), 'canonical');
			}

			if ($page > 1) {
				$this->document->addLink($this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path . (($page - 2) ? '&page=' . ($page - 1) : '')), 'prev');
			}

			if ($limit && ceil($product_total / $limit) > $page) {
				$this->document->addLink($this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path . '&page=' . ($page + 1)), 'next');
			}

			// Filter Data passed to View
			$data['pb_facets'] = $filter_result['facets'];
			$data['pb_active_filters'] = $filter_result['active_filters'];
			$data['pb_stats'] = $filter_result['stats'];
			$data['pb_price_bounds'] = $filter_result['price_bounds'];
			$data['pb_total_matching'] = $product_total;
			$data['pb_sort'] = $pb_sort;
			$data['pb_path'] = $path;
			$data['clear_filters_url'] = $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path);

			$data['sort'] = $sort;
			$data['order'] = $order;
			$data['limit'] = $limit;
			$data['continue'] = $this->url->link('common/home', 'language=' . $this->config->get('config_language'));

			$data['column_left'] = $this->load->controller('common/column_left');
			$data['column_right'] = $this->load->controller('common/column_right');
			$data['content_top'] = $this->load->controller('common/content_top');
			$data['content_bottom'] = $this->load->controller('common/content_bottom');
			$data['footer'] = $this->load->controller('common/footer');
			$data['header'] = $this->load->controller('common/header');

			$this->response->setOutput($this->load->view('product/category', $data));
		} else {
			return new \Opencart\System\Engine\Action('error/not_found');
		}

		return null;
	}

	/**
	 * All Categories Directory
	 *
	 * @return \Opencart\System\Engine\Action|null
	 */
	public function all(): ?\Opencart\System\Engine\Action {
		$this->load->language('product/category');
		$this->load->model('catalog/category');
		$this->load->model('catalog/product');
		$this->load->model('tool/image');

		$this->document->setTitle('All Wholesale Categories & Products | PoolBuy B2B Marketplace');
		$this->document->setDescription('Browse all 14 core wholesale categories, specialized subcategories, and verified B2B manufacturers and suppliers on PoolBuy.');
		$this->document->setKeywords('wholesale categories, B2B marketplace, bulk suppliers India, manufacturing directory, buy in bulk');

		$data['breadcrumbs'] = [];
		$data['breadcrumbs'][] = [
			'text' => $this->language->get('text_home'),
			'href' => $this->url->link('common/home', 'language=' . $this->config->get('config_language'))
		];
		$data['breadcrumbs'][] = [
			'text' => 'All Categories',
			'href' => $this->url->link('product/category', 'language=' . $this->config->get('config_language'))
		];

		$data['heading_title'] = 'All Wholesale Categories & Products';
		$data['text_subtitle'] = 'Explore our complete B2B directory across 14 major wholesale industries. Source directly from verified GST manufacturers, distributors, and bulk suppliers.';

		$data['categories'] = [];
		$parent_categories = $this->model_catalog_category->getCategories(0);

		foreach ($parent_categories as $parent) {
			$cat_id = (int)$parent['category_id'];

			// Level 2 Subcategories
			$children_data = [];
			$children = $this->model_catalog_category->getCategories($cat_id);

			foreach ($children as $child) {
				$filter_data = [
					'filter_category_id'  => (int)$child['category_id'],
					'filter_sub_category' => true
				];

				$child_total = $this->config->get('config_product_count') ? $this->model_catalog_product->getTotalProducts($filter_data) : 0;

				$children_data[] = [
					'category_id'   => (int)$child['category_id'],
					'name'          => $child['name'],
					'product_total' => $child_total,
					'href'          => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $cat_id . '_' . $child['category_id'])
				];
			}

			// Parent product count
			$filter_data = [
				'filter_category_id'  => $cat_id,
				'filter_sub_category' => true
			];
			$prod_total = $this->model_catalog_product->getTotalProducts($filter_data);

			// Image
			if (!empty($parent['image']) && is_file(DIR_IMAGE . html_entity_decode($parent['image'], ENT_QUOTES, 'UTF-8'))) {
				$image = $this->model_tool_image->resize($parent['image'], 400, 300);
			} else {
				$image = $this->model_tool_image->resize('placeholder.png', 400, 300);
			}

			$data['categories'][] = [
				'category_id'   => $cat_id,
				'name'          => $parent['name'],
				'description'   => !empty($parent['description']) ? trim(strip_tags(html_entity_decode($parent['description'], ENT_QUOTES, 'UTF-8'))) : '',
				'image'         => $image,
				'product_total' => $prod_total,
				'subcategories' => $children_data,
				'href'          => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $cat_id)
			];
		}

		$data['rfq_action'] = $this->url->link('common/home', 'language=' . $this->config->get('config_language')) . '#pb-rfq-card';
		$data['marketplace'] = $this->url->link('extension/poolbuy/pool', 'language=' . $this->config->get('config_language'));

		$data['column_left'] = $this->load->controller('common/column_left');
		$data['column_right'] = $this->load->controller('common/column_right');
		$data['content_top'] = $this->load->controller('common/content_top');
		$data['content_bottom'] = $this->load->controller('common/content_bottom');
		$data['footer'] = $this->load->controller('common/footer');
		$data['header'] = $this->load->controller('common/header');

		$this->response->setOutput($this->load->view('product/category_all', $data));

		return null;
	}
}
