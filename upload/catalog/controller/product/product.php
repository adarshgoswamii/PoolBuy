<?php
namespace Opencart\Catalog\Controller\Product;
/**
 * Class Product
 *
 * @package Opencart\Catalog\Controller\Product
 */
class Product extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return ?\Opencart\System\Engine\Action
	 */
	public function index(): ?\Opencart\System\Engine\Action {
		$this->load->language('product/product');

		if (isset($this->request->get['product_id'])) {
			$product_id = (int)$this->request->get['product_id'];
		} else {
			$product_id = 0;
		}

		$this->load->model('catalog/product');

		$product_info = $this->model_catalog_product->getProduct($product_id);

		if ($product_info) {
			$this->document->setTitle($product_info['meta_title']);
			$this->document->setDescription($product_info['meta_description']);
			$this->document->setKeywords($product_info['meta_keyword']);
			$this->document->addLink($this->url->link('product/product', 'language=' . $this->config->get('config_language') . '&product_id=' . $product_id), 'canonical');

			$data['breadcrumbs'] = [];

			$data['breadcrumbs'][] = [
				'text' => $this->language->get('text_home'),
				'href' => $this->url->link('common/home', 'language=' . $this->config->get('config_language'))
			];

			// Category
			$this->load->model('catalog/category');

			if (isset($this->request->get['path'])) {
				$path = '';

				$parts = explode('_', (string)$this->request->get['path']);

				$category_id = (int)array_pop($parts);

				foreach ($parts as $path_id) {
					if (!$path) {
						$path = $path_id;
					} else {
						$path .= '_' . $path_id;
					}

					$category_info = $this->model_catalog_category->getCategory((int)$path_id);

					if ($category_info) {
						$data['breadcrumbs'][] = [
							'text' => $category_info['name'],
							'href' => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $path)
						];
					}
				}

				// Set the last category breadcrumb
				$category_info = $this->model_catalog_category->getCategory($category_id);

				if ($category_info) {
					$url = '';

					if (isset($this->request->get['sort'])) {
						$url .= '&sort=' . $this->request->get['sort'];
					}

					if (isset($this->request->get['order'])) {
						$url .= '&order=' . $this->request->get['order'];
					}

					if (isset($this->request->get['page'])) {
						$url .= '&page=' . $this->request->get['page'];
					}

					if (isset($this->request->get['limit'])) {
						$url .= '&limit=' . $this->request->get['limit'];
					}

					$data['breadcrumbs'][] = [
						'text' => $category_info['name'],
						'href' => $this->url->link('product/category', 'language=' . $this->config->get('config_language') . '&path=' . $this->request->get['path'] . $url)
					];
				}
			}

			// Manufacturer
			$this->load->model('catalog/manufacturer');

			if (isset($this->request->get['manufacturer_id'])) {
				$data['breadcrumbs'][] = [
					'text' => $this->language->get('text_brand'),
					'href' => $this->url->link('product/manufacturer', 'language=' . $this->config->get('config_language'))
				];

				$url = '';

				if (isset($this->request->get['sort'])) {
					$url .= '&sort=' . $this->request->get['sort'];
				}

				if (isset($this->request->get['order'])) {
					$url .= '&order=' . $this->request->get['order'];
				}

				if (isset($this->request->get['page'])) {
					$url .= '&page=' . $this->request->get['page'];
				}

				if (isset($this->request->get['limit'])) {
					$url .= '&limit=' . $this->request->get['limit'];
				}

				$manufacturer_info = $this->model_catalog_manufacturer->getManufacturer($this->request->get['manufacturer_id']);

				if ($manufacturer_info) {
					$data['breadcrumbs'][] = [
						'text' => $manufacturer_info['name'],
						'href' => $this->url->link('product/manufacturer.info', 'language=' . $this->config->get('config_language') . '&manufacturer_id=' . $this->request->get['manufacturer_id'] . $url)
					];
				}
			}

			if (isset($this->request->get['search']) || isset($this->request->get['tag'])) {
				$url = '';

				if (isset($this->request->get['search'])) {
					$url .= '&search=' . $this->request->get['search'];
				}

				if (isset($this->request->get['tag'])) {
					$url .= '&tag=' . $this->request->get['tag'];
				}

				if (isset($this->request->get['description'])) {
					$url .= '&description=' . $this->request->get['description'];
				}

				if (isset($this->request->get['category_id'])) {
					$url .= '&category_id=' . $this->request->get['category_id'];
				}

				if (isset($this->request->get['sub_category'])) {
					$url .= '&sub_category=' . $this->request->get['sub_category'];
				}

				if (isset($this->request->get['sort'])) {
					$url .= '&sort=' . $this->request->get['sort'];
				}

				if (isset($this->request->get['order'])) {
					$url .= '&order=' . $this->request->get['order'];
				}

				if (isset($this->request->get['page'])) {
					$url .= '&page=' . $this->request->get['page'];
				}

				if (isset($this->request->get['limit'])) {
					$url .= '&limit=' . $this->request->get['limit'];
				}

				$data['breadcrumbs'][] = [
					'text' => $this->language->get('text_search'),
					'href' => $this->url->link('product/search', 'language=' . $this->config->get('config_language') . $url)
				];
			}

			$url = '';

			if (isset($this->request->get['path'])) {
				$url .= '&path=' . $this->request->get['path'];
			}

			if (isset($this->request->get['filter'])) {
				$url .= '&filter=' . $this->request->get['filter'];
			}

			if (isset($this->request->get['manufacturer_id'])) {
				$url .= '&manufacturer_id=' . $this->request->get['manufacturer_id'];
			}

			if (isset($this->request->get['search'])) {
				$url .= '&search=' . $this->request->get['search'];
			}

			if (isset($this->request->get['tag'])) {
				$url .= '&tag=' . $this->request->get['tag'];
			}

			if (isset($this->request->get['description'])) {
				$url .= '&description=' . $this->request->get['description'];
			}

			if (isset($this->request->get['category_id'])) {
				$url .= '&category_id=' . $this->request->get['category_id'];
			}

			if (isset($this->request->get['sub_category'])) {
				$url .= '&sub_category=' . $this->request->get['sub_category'];
			}

			if (isset($this->request->get['sort'])) {
				$url .= '&sort=' . $this->request->get['sort'];
			}

			if (isset($this->request->get['order'])) {
				$url .= '&order=' . $this->request->get['order'];
			}

			if (isset($this->request->get['page'])) {
				$url .= '&page=' . $this->request->get['page'];
			}

			if (isset($this->request->get['limit'])) {
				$url .= '&limit=' . $this->request->get['limit'];
			}

			$data['breadcrumbs'][] = [
				'text' => $product_info['name'],
				'href' => $this->url->link('product/product', 'language=' . $this->config->get('config_language') . $url . '&product_id=' . $product_id)
			];

			$this->document->addScript('catalog/view/javascript/jquery/magnific/jquery.magnific-popup.min.js');
			$this->document->addStyle('catalog/view/javascript/jquery/magnific/magnific-popup.css');

			// Register scoped PDP top info & pool card assets
			$this->document->addStyle('catalog/view/stylesheet/pb-pdp.css?v=20261026');
			$this->document->addScript('catalog/view/javascript/pb-pdp.js?v=20261026', 'footer');

			// Register scoped PDP product options assets
			$this->document->addStyle('catalog/view/stylesheet/pb-options.css?v=20261027');
			$this->document->addScript('catalog/view/javascript/pb-options.js?v=20261027', 'footer');

			$data['heading_title'] = $product_info['name'];

			$data['text_minimum'] = sprintf($this->language->get('text_minimum'), $product_info['minimum']);
			$data['text_login'] = sprintf($this->language->get('text_login'), $this->url->link('account/login', 'language=' . $this->config->get('config_language')), $this->url->link('account/register', 'language=' . $this->config->get('config_language')));
			$data['text_reviews'] = sprintf($this->language->get('text_reviews'), (int)$product_info['reviews']);

			$data['tab_review'] = sprintf($this->language->get('tab_review'), $product_info['reviews']);

			$data['error_upload_size'] = sprintf($this->language->get('error_upload_size'), $this->config->get('config_file_max_size'));

			$data['config_file_max_size'] = ((int)$this->config->get('config_file_max_size') * 1024 * 1024);

			$this->session->data['upload_token'] = oc_token(32);

			$data['upload'] = $this->url->link('tool/upload', 'language=' . $this->config->get('config_language') . '&upload_token=' . $this->session->data['upload_token']);

			$data['product_id'] = $product_id;

			$manufacturer_info = $this->model_catalog_manufacturer->getManufacturer($product_info['manufacturer_id']);

			if ($manufacturer_info) {
				$data['manufacturer'] = $manufacturer_info['name'];
			} else {
				$data['manufacturer'] = '';
			}

			$data['manufacturers'] = $this->url->link('product/manufacturer.info', 'language=' . $this->config->get('config_language') . '&manufacturer_id=' . $product_info['manufacturer_id']);
			$data['model'] = $product_info['model'];

			$data['product_codes'] = [];

			$results = $this->model_catalog_product->getCodes($product_id);

			foreach ($results as $result) {
				if ($result['status']) {
					$data['product_codes'][] = $result;
				}
			}

			$data['reward'] = $product_info['reward'];
			$data['points'] = $product_info['points'];
			$data['description'] = html_entity_decode($product_info['description'], ENT_QUOTES, 'UTF-8');

			// Stock Status
			$data['is_in_stock'] = $product_info['quantity'] > 0 && !$this->hasRequiredOptionsWithoutStock($product_info);
			if (!$data['is_in_stock']) {
				$stock_status_id = $product_info['stock_status_id'];
			} elseif (!$this->config->get('config_stock_display')) {
				$stock_status_id = (int)$this->config->get('config_stock_status_id');
			} else {
				$stock_status_id = 0;
			}

			// Stock Status
			$this->load->model('localisation/stock_status');

			$stock_status_info = $this->model_localisation_stock_status->getStockStatus($stock_status_id);

			if ($stock_status_info) {
				$data['stock'] = $stock_status_info['name'];
			} else {
				$data['stock'] = $product_info['quantity'];
			}

			$data['reviews'] = (int)$product_info['reviews'];
			$data['product_schema'] = json_encode([
				'@context' => 'https://schema.org',
				'@type'    => 'Product',
				'name'     => html_entity_decode($product_info['name'], ENT_QUOTES, 'UTF-8'),
				'sku'      => $product_info['sku'] ?? $product_info['model'],
				'url'      => html_entity_decode($this->url->link('product/product', 'product_id=' . (int)$product_id), ENT_QUOTES, 'UTF-8')
			], JSON_HEX_TAG | JSON_HEX_AMP | JSON_INVALID_UTF8_SUBSTITUTE);
			$data['rating'] = $product_info['rating'];
			$data['review_status'] = (int)$this->config->get('config_review_status');
			$data['review'] = $this->load->controller('product/review');

			$data['wishlist_add'] = $this->url->link('account/wishlist.add', 'language=' . $this->config->get('config_language'));
			$data['compare_add'] = $this->url->link('product/compare.add', 'language=' . $this->config->get('config_language'));

			// Image
			$this->load->model('tool/image');

			if ($product_info['image'] && is_file(DIR_IMAGE . html_entity_decode($product_info['image'], ENT_QUOTES, 'UTF-8'))) {
				$data['popup'] = $this->model_tool_image->resize($product_info['image'], $this->config->get('config_image_popup_width'), $this->config->get('config_image_popup_height'));
				$data['thumb'] = $this->model_tool_image->resize($product_info['image'], $this->config->get('config_image_thumb_width'), $this->config->get('config_image_thumb_height'));
			} else {
				$data['popup'] = '';
				$data['thumb'] = '';
			}

			$data['images'] = [];

			$results = $this->model_catalog_product->getImages($product_id);

			foreach ($results as $result) {
				if ($result['image'] && is_file(DIR_IMAGE . html_entity_decode($result['image'], ENT_QUOTES, 'UTF-8'))) {
					$data['images'][] = [
						'popup' => $this->model_tool_image->resize($result['image'], $this->config->get('config_image_popup_width'), $this->config->get('config_image_popup_height')),
						'thumb' => $this->model_tool_image->resize($result['image'], $this->config->get('config_image_additional_width'), $this->config->get('config_image_additional_height'))
					];
				}
			}

			if ($this->customer->isLogged() || !$this->config->get('config_customer_price')) {
				$data['price'] = $this->currency->format($this->tax->calculate($product_info['price'], $product_info['tax_class_id'], $this->config->get('config_tax')), $this->session->data['currency']);
			} else {
				$data['price'] = false;
			}

			if ((float)$product_info['special']) {
				$data['special'] = $this->currency->format($this->tax->calculate($product_info['special'], $product_info['tax_class_id'], $this->config->get('config_tax')), $this->session->data['currency']);
			} else {
				$data['special'] = false;
			}

			if ($this->config->get('config_tax')) {
				$data['tax'] = $this->currency->format((float)$product_info['special'] ? $product_info['special'] : $product_info['price'], $this->session->data['currency']);
			} else {
				$data['tax'] = false;
			}

			$discounts = $this->model_catalog_product->getDiscounts($product_id);

			$data['discounts'] = [];

			if ($this->customer->isLogged() || !$this->config->get('config_customer_price')) {
				foreach ($discounts as $discount) {
					$data['discounts'][] = ['price' => $this->currency->format($this->tax->calculate($discount['price'], $product_info['tax_class_id'], $this->config->get('config_tax')), $this->session->data['currency'])] + $discount;
				}
			}

			$data['options'] = [];

			// Check if product is variant
			if ($product_info['master_id']) {
				$master_id = (int)$product_info['master_id'];
			} else {
				$master_id = (int)$product_id;
			}

			$product_options = $this->model_catalog_product->getOptions($master_id);

			foreach ($product_options as $option) {
				if ($product_id && !isset($product_info['override']['variant'][$option['product_option_id']])) {
					$product_option_value_data = [];

					foreach ($option['product_option_value'] as $option_value) {
						if (!$option_value['subtract'] || ($option_value['quantity'] > 0)) {
							if ((($this->config->get('config_customer_price') && $this->customer->isLogged()) || !$this->config->get('config_customer_price')) && (float)$option_value['price']) {
								$price = $this->currency->format($this->tax->calculate($option_value['price'], $product_info['tax_class_id'], $this->config->get('config_tax')), $this->session->data['currency']);
							} else {
								$price = false;
							}

							if ($option_value['image'] && is_file(DIR_IMAGE . html_entity_decode($option_value['image'], ENT_QUOTES, 'UTF-8'))) {
								$image = $option_value['image'];
							} else {
								$image = '';
							}

							$product_option_value_data[] = [
								'image' => $this->model_tool_image->resize($image, 50, 50),
								'price' => $price
							] + $option_value;
						}
					}

					$data['options'][] = ['product_option_value' => $product_option_value_data] + $option;
				}
			}

			// Subscriptions
			$data['subscription_plans'] = [];

			$results = $this->model_catalog_product->getSubscriptions($product_id);

			foreach ($results as $result) {
				$description = '';

				if ($this->customer->isLogged() || !$this->config->get('config_customer_price')) {
					if ($result['duration']) {
						$price = ($product_info['special'] ?: $product_info['price']) / $result['duration'];
					} else {
						$price = ($product_info['special'] ?: $product_info['price']);
					}

					$price = $this->currency->format($this->tax->calculate($price, $product_info['tax_class_id'], $this->config->get('config_tax')), $this->session->data['currency']);
					$cycle = $result['cycle'];
					$frequency = $this->language->get('text_' . $result['frequency']);
					$duration = $result['duration'];

					if ($duration) {
						$description = sprintf($this->language->get('text_subscription_duration'), $price, $cycle, $frequency, $duration);
					} else {
						$description = sprintf($this->language->get('text_subscription_cancel'), $price, $cycle, $frequency);
					}
				}

				$data['subscription_plans'][] = ['description' => $description] + $result;
			}

			if ($product_info['minimum']) {
				$data['minimum'] = $product_info['minimum'];
			} else {
				$data['minimum'] = 1;
			}

			$data['share'] = $this->url->link('product/product', 'language=' . $this->config->get('config_language') . '&product_id=' . $product_id);

			$data['attribute_groups'] = $this->model_catalog_product->getAttributes($product_id);

			$data['related'] = $this->load->controller('product/related');

			$data['tags'] = [];

			if ($product_info['tag']) {
				$tags = explode(',', $product_info['tag']);

				foreach ($tags as $tag) {
					$data['tags'][] = [
						'tag'  => trim($tag),
						'href' => $this->url->link('product/search', 'language=' . $this->config->get('config_language') . '&tag=' . trim($tag))
					];
				}
			}

			if ($this->config->get('config_product_report_status')) {
				$this->model_catalog_product->addReport($product_id, oc_get_ip());
			}

			$data['language'] = $this->config->get('config_language');

			$data['column_left'] = $this->load->controller('common/column_left');
			$data['column_right'] = $this->load->controller('common/column_right');
			$data['content_top'] = $this->load->controller('common/content_top');
			$data['content_bottom'] = $this->load->controller('common/content_bottom');
			$data['footer'] = $this->load->controller('common/footer');
			$data['header'] = $this->load->controller('common/header');

			// PoolBuy pool status widget. Returns an empty string when the extension
			// is disabled or this product has no visible pool, so the stock product
			// page is unaffected in either case.
			$data['poolbuy_widget'] = '';

			// Custom hero pool widget is rendered directly in product.twig buy box
			$data['poolbuy_widget'] = '';

			// =========================================================
			// PoolBuy B2B Dynamic Pricing Engine & Unified Wholesale Tiers
			// =========================================================
			if (!class_exists('Opencart\System\Library\Extension\Poolbuy\PricingService')) {
				$pricing_service_path = DIR_EXTENSION . 'poolbuy/system/library/pricing_service.php';
				if (is_file($pricing_service_path)) {
					require_once($pricing_service_path);
				}
			}

			$tax_class_id = (int)$product_info['tax_class_id'];
			$gst_rate = \Opencart\System\Library\Extension\Poolbuy\PricingService::getGstRateByTaxClass($tax_class_id);
			$data['gst_rate'] = $gst_rate;
			$data['tax_class_id'] = $tax_class_id;

			$moq = (int)($data['minimum'] > 0 ? $data['minimum'] : 1);
			$base_price = (float)$product_info['price'];

			$data['has_active_pool'] = false;
			$data['pool_info'] = null;
			$raw_tiers = [];

			if ($this->config->get('module_poolbuy_status')) {
				$this->load->model('extension/poolbuy/poolbuy/pool');
				$pool = $this->model_extension_poolbuy_poolbuy_pool->getPoolByProductId((int)$product_id);

				if ($pool && in_array($pool['status'], ['active', 'reached'], true)) {
					$data['has_active_pool'] = true;
					$pool_tiers = $this->model_extension_poolbuy_poolbuy_pool->getTiers((int)$pool['pool_id']);
					if (!empty($pool_tiers)) {
						$raw_tiers = $pool_tiers;
					}

					$join_url = $this->url->link('extension/poolbuy/join', 'language=' . $this->config->get('config_language') . '&pool_id=' . (int)$pool['pool_id']);

					$min_buyer = (int)($pool['min_qty_per_buyer'] ?? 0);
					$moq_buyer = $min_buyer > 0 ? $min_buyer : $moq;

					$data['pool_info'] = [
						'pool_id'         => (int)$pool['pool_id'],
						'status'          => $pool['status'],
						'reference'       => $pool['reference'] ?? '',
						'reserved_qty'    => (int)$pool['reserved_qty'],
						'moq_target'      => (int)$pool['moq_target'],
						'unit_label'      => $pool['unit_label'] ?? 'Units',
						'moq_buyer'       => $moq_buyer,
						'fill_percentage' => $pool['moq_target'] > 0 ? min(100, (int)round(($pool['reserved_qty'] / $pool['moq_target']) * 100)) : 0,
						'join_url'        => $join_url
					];

					if ($min_buyer > 0) {
						$moq = $min_buyer;
						$data['minimum'] = $moq;
					}
				}
			}

			// Seller & Manufacturer details for Left Column card
			$data['seller'] = [
				'name'         => !empty($pool['seller_name']) ? (string)$pool['seller_name'] : (!empty($product_info['manufacturer']) ? (string)$product_info['manufacturer'] : 'Supplier details on request'),
				'location'     => !empty($pool['seller_location']) ? (string)$pool['seller_location'] : '',
				'rating'       => !empty($pool['seller_rating']) && (float)$pool['seller_rating'] > 0 ? number_format((float)$pool['seller_rating'], 1) : '',
				'rating_count' => !empty($pool['seller_rating_count']) && (int)$pool['seller_rating_count'] > 0 ? (int)$pool['seller_rating_count'] : 0,
				'gst_verified' => isset($pool['gst_verified']) ? (bool)$pool['gst_verified'] : false,
				'verified'     => isset($pool['verified_seller']) ? (bool)$pool['verified_seller'] : false
			];

			$data['pool_participants'] = [];
			$data['pool_logistics'] = null;
			if (!empty($pool['pool_id'])) {
				$recent = $this->model_extension_poolbuy_poolbuy_pool->getRecentParticipants((int)$pool['pool_id'], 5);
				foreach ($recent as $rp) {
					$data['pool_participants'][] = [
						'quantity' => (int)$rp['quantity'],
						'label'    => (int)($rp['order_total'] ?? 0) > 0 ? 'Wholesale Partner' : 'Commercial Buyer',
						'date'     => date('d M Y', strtotime((string)$rp['date_added']))
					];
				}
				$data['pool_logistics'] = [
					'min_qty'        => $pool['min_qty_per_buyer'] ?? $moq,
					'unit_label'     => $pool['unit_label'] ?? 'Units',
					'lead_time'      => !empty($pool['lead_time']) ? $pool['lead_time'] : 'Ask supplier',
					'shipping_terms' => !empty($pool['shipping_terms']) ? $pool['shipping_terms'] : 'Ask supplier'
				];
			}

			if (empty($raw_tiers)) {
				$discounts = $this->model_catalog_product->getDiscounts($product_id);
				if (!empty($discounts)) {
					$discount_tiers = [];
					$discount_tiers[] = [
						'min_qty' => $moq,
						'price'   => $base_price
					];
					foreach ($discounts as $d) {
						$qty = (int)$d['quantity'];
						$price = (float)$d['price'];
						if ($qty > $moq) {
							$discount_tiers[] = [
								'min_qty' => $qty,
								'price'   => $price
							];
						}
					}
					usort($discount_tiers, static fn (array $a, array $b): int => $a['min_qty'] <=> $b['min_qty']);
					$tierCount = count($discount_tiers);
					for ($i = 0; $i < $tierCount; $i++) {
						if ($i + 1 < $tierCount) {
							$discount_tiers[$i]['max_qty'] = $discount_tiers[$i + 1]['min_qty'] - 1;
						} else {
							$discount_tiers[$i]['max_qty'] = null;
						}
					}
					$raw_tiers = $discount_tiers;
				} else {
					$raw_tiers = [
						[
							'min_qty' => $moq,
							'max_qty' => null,
							'price'   => $base_price
						]
					];
				}
			}

			$unit_label = $data['pool_info']['unit_label'] ?? 'Units';
			$validated_tiers = \Opencart\System\Library\Extension\Poolbuy\PricingService::validateAndFilterTiers($raw_tiers, $base_price, $moq, (int)$product_id, $unit_label);
			$unified_tiers = !empty($validated_tiers) ? $validated_tiers : \Opencart\System\Library\Extension\Poolbuy\PricingService::normaliseTiers($raw_tiers, $base_price, $moq, $unit_label);

			$pool_reserved = (int)($data['pool_info']['reserved_qty'] ?? 0);
			$active_pool_tier_index = 0;
			foreach ($unified_tiers as $idx => $tier_item) {
				if ($pool_reserved >= $tier_item['min_qty']) {
					$active_pool_tier_index = $idx;
				}
			}

			$tier_count = count($unified_tiers);
			foreach ($unified_tiers as $idx => &$tier_item) {
				$is_active = ($idx === $active_pool_tier_index);
				$is_best = ($idx === $tier_count - 1 && $tier_count > 1);
				$tier_item['is_active'] = $is_active;
				$tier_item['is_best_price'] = $is_best;

				if ($is_active && $is_best) {
					$tier_item['badge_text'] = 'Current • Best price';
					$tier_item['badge_class'] = 'bg-primary';
				} elseif ($is_active) {
					$tier_item['badge_text'] = 'Current';
					$tier_item['badge_class'] = 'bg-primary';
				} elseif ($is_best) {
					$tier_item['badge_text'] = 'Best price';
					$tier_item['badge_class'] = 'bg-success';
				} else {
					$tier_item['badge_text'] = '';
					$tier_item['badge_class'] = '';
				}

				if ($idx === 0) {
					$tier_item['subtitle'] = 'Starting price';
				} else {
					$tier_item['subtitle'] = $tier_item['savings_percent'] > 0 ? 'Save ' . $tier_item['savings_percent'] . '%' : 'Wholesale Tier';
				}
			}
			unset($tier_item);

			$data['unified_tiers'] = $unified_tiers;
			$data['active_pool_tier_index'] = $active_pool_tier_index;
			$data['base_price_formatted'] = \Opencart\System\Library\Extension\Poolbuy\PricingService::formatMoney($base_price);

			$current_unit_price = \Opencart\System\Library\Extension\Poolbuy\PricingService::currentUnitPrice($unified_tiers, $moq, $base_price);
			$data['initial_line'] = \Opencart\System\Library\Extension\Poolbuy\PricingService::calculateLineTotal($current_unit_price, $moq, $gst_rate, $base_price, $moq);
			$data['next_tier'] = \Opencart\System\Library\Extension\Poolbuy\PricingService::nextTier($unified_tiers, $moq, $current_unit_price);
			$data['pool_next_tier'] = null;

			if (!empty($data['pool_info']) && !empty($pool)) {
				$pool_unit_rate = \Opencart\System\Library\Extension\Poolbuy\PricingService::currentUnitPrice($unified_tiers, $pool_reserved, $base_price);
				$data['pool_info']['current_rate'] = $pool_unit_rate;
				$data['pool_info']['current_rate_formatted'] = \Opencart\System\Library\Extension\Poolbuy\PricingService::formatMoney($pool_unit_rate);

				$pool_savings_pct = 0;
				if ($base_price > 0 && $pool_unit_rate < $base_price) {
					$pool_savings_pct = (int)round((($base_price - $pool_unit_rate) / $base_price) * 100);
				}
				$data['pool_info']['savings_percent'] = $pool_savings_pct;

				$seconds_left = max(0, strtotime((string)($pool['date_end'] ?? '')) - time());
				if ($seconds_left < 86400) {
					$hours_left = max(1, (int)floor($seconds_left / 3600));
					$data['pool_info']['time_left_text'] = $hours_left === 1 ? '1 hour left' : $hours_left . ' hours left';
					$data['pool_info']['days_left'] = 1;
				} else {
					$days_left = (int)ceil($seconds_left / 86400);
					$data['pool_info']['time_left_text'] = $days_left === 1 ? '1 day left' : $days_left . ' days left';
					$data['pool_info']['days_left'] = $days_left;
				}

				$data['pool_next_tier'] = \Opencart\System\Library\Extension\Poolbuy\PricingService::nextTier($unified_tiers, $pool_reserved, $pool_unit_rate);

				// Unit label singular derivation for clean B2B price label
				$raw_unit = !empty($data['pool_info']['unit_label']) ? trim($data['pool_info']['unit_label']) : 'Units';
				$unit_singular = rtrim($raw_unit, 'sS');
				if (strtolower($raw_unit) === 'boxes') {
					$unit_singular = 'box';
				} elseif (empty($unit_singular)) {
					$unit_singular = 'unit';
				}
				$data['pool_info']['unit_label_singular'] = $unit_singular;

				// Urgency under 48 hours flag (amber text ONLY when under 48h)
				$data['pool_info']['is_urgent_48h'] = ($seconds_left > 0 && $seconds_left < 172800);

				// Lead time from real pool logistics data
				$data['lead_time'] = !empty($pool['lead_time']) ? trim((string)$pool['lead_time']) : '';
				if (!empty($data['lead_time'])) {
					$data['dispatches_in_text'] = sprintf($this->language->get('text_pdp_dispatches_in'), $data['lead_time']);
				} else {
					$data['dispatches_in_text'] = '';
				}

				// PDP Top Info & Pool Summary Card Language Keys
				$data['text_pdp_group_buy_pool'] = $this->language->get('text_pdp_group_buy_pool');
				$data['text_pdp_supplier'] = $this->language->get('text_pdp_supplier');
				$data['text_pdp_sku'] = $this->language->get('text_pdp_sku');
				$data['text_pdp_verified_supplier'] = $this->language->get('text_pdp_verified_supplier');
				$data['text_pdp_dispatches_in'] = $this->language->get('text_pdp_dispatches_in');
				$data['text_pdp_pool_price'] = $this->language->get('text_pdp_pool_price');
				$data['text_pdp_per_unit_ex_gst'] = $this->language->get('text_pdp_per_unit_ex_gst');
				$data['text_pdp_direct_price'] = $this->language->get('text_pdp_direct_price');
				$data['text_pdp_savings_msg'] = $this->language->get('text_pdp_savings_msg');
				$data['text_pdp_next_tier_unlock'] = $this->language->get('text_pdp_next_tier_unlock');
				$data['text_pdp_best_price_unlocked'] = $this->language->get('text_pdp_best_price_unlocked');
				$data['text_pdp_first_to_join'] = $this->language->get('text_pdp_first_to_join');
				$data['text_pdp_pool_ref'] = $this->language->get('text_pdp_pool_ref');
				$data['text_pdp_copy_ref'] = $this->language->get('text_pdp_copy_ref');
				$data['text_pdp_copied'] = $this->language->get('text_pdp_copied');
			}

			$data['pricing_config_json'] = json_encode([
				'product_id'             => (int)$product_id,
				'base_price'             => $base_price,
				'base_price_formatted'   => $data['base_price_formatted'],
				'moq'                    => $moq,
				'gst_rate'               => $gst_rate,
				'tiers'                  => $unified_tiers,
				'currency_symbol'        => '₹',
				'has_active_pool'        => $data['has_active_pool'],
				'pool_id'                => $data['pool_info']['pool_id'] ?? 0,
				'pool_reserved'          => $pool_reserved,
				'active_pool_tier_index' => $active_pool_tier_index,
				'unit_label'             => $unit_label,
				'join_url_base'          => str_replace('&amp;', '&', (string)($data['pool_info']['join_url'] ?? ''))
			], JSON_UNESCAPED_SLASHES);

			// Clear legacy discounts list to avoid duplicate tier rendering
			$data['discounts'] = [];

			$this->response->setOutput($this->load->view('product/product', $data));
		} else {
			return new \Opencart\System\Engine\Action('error/not_found');
		}

		return null;
	}

	/**
	 * Check to make sure that none of the required product options is without stock
	 *
	 * @param array<string, mixed> $product_info
	 *
	 * @return bool
	 */
	protected function hasRequiredOptionsWithoutStock(array $product_info): bool {
		if ($product_info['master_id']) {
			$master_id = (int)$product_info['master_id'];
		} else {
			$master_id = (int)$product_info['product_id'];
		}

		$product_options = $this->model_catalog_product->getOptions($master_id);

		foreach ($product_options as $product_option) {
			if (!$product_option['required']) {
				continue;
			}
			$product_option_id = $product_option['product_option_id'];

			$has_stock = false;

			$type = $product_option['type'];
			if ($type == 'select' || $type == 'radio' || $type == 'checkbox') {
				foreach ($product_option['product_option_value'] as $product_option_value) {
					$product_option_value_id = $product_option_value['product_option_value_id'];
					if (!empty($product_info['override']['variant'][$product_option_id])) {
						if (!isset($product_info['variant'][$product_option_id])) {
							// option value is not used in variant product
							continue;
						}
						$value = $product_info['variant'][$product_option_id];
						if (!is_array($value)) {
							$value = [$value];
						}
						if (!in_array($product_option_value_id, $value)) {
							// option value is not used in variant product
							continue;
						}
					}
					if (!$product_option_value['subtract']) {
						// at least one required product option value can still be chosen
						$has_stock = true;
						break;
					}
					if ($product_option_value['quantity'] > 0) {
						// at least one required product option value still has some stock
						$has_stock = true;
						break;
					}
				}
				if (!$has_stock) {
					return true;
				}
			} else {
				$has_stock = true;
			}

			if (!$has_stock) {
				return true;
			}
		}

		return false;
	}
}
