<?php
namespace Opencart\Catalog\Controller\Common;

use Opencart\System\Library\Extension\Poolbuy\LocationHelper;

/**
 * Class Search
 *
 * Can be called from $this->load->controller('common/search');
 *
 * @package Opencart\Catalog\Controller\Common
 */
class Search extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return string
	 */
	public function index(): string {
		$this->load->language('common/search');

		$data['text_search'] = $this->language->get('text_search');

		$data['action'] = $this->url->link('common/search.redirect', 'language=' . $this->config->get('config_language'));

		if (isset($this->request->get['search'])) {
			$data['search'] = $this->request->get['search'];
		} else {
			$data['search'] = '';
		}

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
		$data['pb_location_title'] = sprintf('Select location. Current: %s', $location['label']);
		$data['pb_location_aria'] = sprintf('Select location. Current: %s', $location['label']);

		return $this->load->view('common/search', $data);
	}

	/**
	 * Redirect
	 */
	public function redirect(): void {
		if (isset($this->request->post['search'])) {
			$search = urlencode(html_entity_decode($this->request->post['search'], ENT_QUOTES, 'UTF-8'));
		} else {
			$search = '';
		}

		$this->response->redirect($this->url->link('product/search', 'language=' . $this->config->get('config_language') . '&search=' . $search, true));
	}
}
