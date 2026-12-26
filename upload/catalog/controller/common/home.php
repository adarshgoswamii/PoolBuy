<?php
namespace Opencart\Catalog\Controller\Common;
/**
 * Class Home
 *
 * Can be called from $this->load->controller('common/home');
 *
 * @package Opencart\Catalog\Controller\Common
 */
class Home extends \Opencart\System\Engine\Controller {
	/**
	 * Index
	 *
	 * @return void
	 */
	public function index(): void {
		$description = $this->config->get('config_description');
		$language_id = $this->config->get('config_language_id');

		if (isset($description[$language_id])) {
			$this->document->setTitle($description[$language_id]['meta_title']);
			$this->document->setDescription($description[$language_id]['meta_description']);
			$this->document->setKeywords($description[$language_id]['meta_keyword']);
		}

		// Home hero compaction assets scoped exclusively to common/home
		$this->document->addStyle('catalog/view/stylesheet/pb-hero-fit.css?v=20261026');
		$this->document->addScript('catalog/view/javascript/pb-hero-fit.js?v=20261026', 'footer');

		$data['column_left'] = $this->load->controller('common/column_left');
		$data['column_right'] = $this->load->controller('common/column_right');
		$data['content_top'] = $this->load->controller('common/content_top');
		$data['content_bottom'] = $this->load->controller('common/content_bottom');

		$data['footer'] = $this->load->controller('common/footer');
		$data['header'] = $this->load->controller('common/header');

		// PoolBuy landing page. Rendered only while the extension is enabled, so
		// disabling PoolBuy restores the stock OpenCart home page without needing
		// this file to be reverted.
		$data['poolbuy_landing'] = '';

		if ($this->config->get('module_poolbuy_status')) {
			$data['poolbuy_landing'] = $this->load->controller('extension/poolbuy/poolbuy/landing');
		}

		$this->response->setOutput($this->load->view('common/home', $data));
	}
}
