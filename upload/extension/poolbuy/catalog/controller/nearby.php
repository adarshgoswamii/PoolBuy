<?php
namespace Opencart\Catalog\Controller\Extension\Poolbuy;

class Nearby extends \Opencart\System\Engine\Controller {
	public function index(): void {
		$catalog = [
			'Cars'               => ['Tata', 'Hyundai', 'Maruti Suzuki', 'Mahindra', 'Kia', 'Toyota', 'Honda', 'Other car'],
			'Two-wheelers'       => ['Honda scooter', 'TVS', 'Hero', 'Bajaj', 'Electric scooter'],
			'Home appliances'    => ['Air conditioner', 'Refrigerator', 'Washing machine', 'Water purifier'],
			'Phones and laptops' => ['Android phone', 'iPhone', 'Laptop', 'Tablet'],
			'Groceries'          => ['Monthly groceries', 'Rice', 'Cooking oil', 'Pulses'],
			'Property'           => ['Apartment', 'Residential plot'],
			'Solar'              => ['Rooftop solar', 'Solar inverter'],
			'Furniture'          => ['Office chair', 'Desk', 'Sofa', 'Bed'],
			'Travel'             => ['Domestic flight', 'International flight'],
			'Group passes'       => ['Dental check-up', 'Fitness membership', 'School supplies'],
			'Wholesale'          => ['Cotton T-shirts', 'Steel utensils', 'Packaging', 'Workwear']
		];
		$periods = ['now' => 'This month', 'soon' => '1–3 months', 'later' => '3–6 months', 'research' => 'Exploring'];
		$session = &$this->session->data;
		$session['pb_nearby'] ??= bin2hex(random_bytes(32));
		$session['pb_nonce'] ??= bin2hex(random_bytes(32));
		$member = $session['pb_nearby'];
		$table = DB_PREFIX . 'pb_interest';
		$path = 'index.php?route=extension/poolbuy/nearby&language=en-gb';
		$ready = $this->db->query("SHOW TABLES LIKE '" . $this->db->escape($table) . "'")->num_rows > 0;
		$post = $this->request->server['REQUEST_METHOD'] === 'POST';
		$input = $post ? $this->request->post : $this->request->get;
		$zone = is_string($input['zone'] ?? null) ? strtoupper(trim($input['zone'])) : '';
		if (preg_match('/^[1-9][0-9]{5}$/D', $zone)) {
			$zone = 'IN-' . substr($zone, 0, 3);
		}
		if (!preg_match('/^[A-Z]{2}-[A-Z0-9]{2,4}$/D', $zone)) {
			$zone = '';
		}
		$item = $input['item'] ?? 'Tata';
		$period = $input['period'] ?? 'now';
		$valid = in_array($item, array_merge(...array_values($catalog)), true) && is_string($period) && isset($periods[$period]);
		if (!$valid) {
			$item = 'Tata';
			$period = 'now';
		}
		$params = http_build_query(compact('zone', 'item', 'period'));
		$url = $path . '&' . $params;
		$message = $session['pb_notice'] ?? '';
		unset($session['pb_notice']);
		if ($ready && $post) {
			$action = $input['action'] ?? '';
			if (!is_string($input['nonce'] ?? null) || !hash_equals($session['pb_nonce'], $input['nonce'])) {
				$message = 'Session expired. Review the details and try again.';
			} elseif (!$zone || !$valid || !in_array($action, ['join', 'leave'], true)) {
				$message = 'Check the product, area and timing.';
			} else {
				$this->db->query("DELETE FROM {$table} WHERE expires <= UTC_TIMESTAMP() LIMIT 100");
				$product = $this->db->escape($item);
				if ($action === 'leave') {
					$this->db->query("DELETE FROM {$table} WHERE member='{$member}' AND zone='{$zone}' AND item='{$product}' AND period='{$period}'");
					$session['pb_notice'] = 'Registration withdrawn.';
				} else {
					$this->db->query("INSERT INTO {$table} (member,zone,item,period,expires)
                        VALUES ('{$member}','{$zone}','{$product}','{$period}',DATE_ADD(UTC_TIMESTAMP(),INTERVAL 24 HOUR))
                        ON DUPLICATE KEY UPDATE expires=VALUES(expires)");
					$session['pb_notice'] = 'Interest saved. Share your link to grow the group.';
				}
				$this->response->redirect(HTTP_SERVER . $url);

				return;
			}
		}
		$mine = $demand = $alternatives = [];
		$joined = false;
		$count = 0;
		if ($ready) {
			$mine = $this->db->query("SELECT zone,item,period FROM {$table} WHERE member='{$member}' AND expires>UTC_TIMESTAMP() ORDER BY expires DESC LIMIT 50")->rows;
			foreach ($mine as &$row) {
				$row['url'] = $path . '&' . http_build_query($row);
				$row['when'] = $periods[$row['period']];
			}
			unset($row);
			if ($zone) {
				$product = $this->db->escape($item);
				$stats = $this->db->query("SELECT COUNT(*) AS n,MAX(member='{$member}') AS joined FROM {$table} WHERE zone='{$zone}' AND item='{$product}' AND period='{$period}' AND expires>UTC_TIMESTAMP()")->row;
				$joined = (bool)$stats['joined'];
				$count = (int)$stats['n'];
				$demand = $this->db->query("SELECT item, COUNT(*) AS n FROM {$table} WHERE zone='{$zone}' AND period='{$period}' AND expires>UTC_TIMESTAMP() GROUP BY item HAVING COUNT(*) >= 3 ORDER BY n DESC,item")->rows;
				// Suggest only public groups for the same area and item, never individual registrations.
				$windows = $this->db->query("SELECT period, COUNT(*) AS n FROM {$table}
					WHERE zone='{$zone}' AND item='{$product}' AND period<>'{$period}' AND expires>UTC_TIMESTAMP()
					GROUP BY period HAVING COUNT(*) >= 3 ORDER BY n DESC,period")->rows;
				foreach ($windows as $window) {
					$code = $window['period'];
					if (isset($periods[$code])) {
						$alternatives[] = [
							'when'  => $periods[$code],
							'count' => (int)$window['n'],
							'url'   => $path . '&' . http_build_query(['zone' => $zone, 'item' => $item, 'period' => $code])
						];
					}
				}
			}
		}
		$this->document->setTitle('Nearby buying groups | PoolBuy');
		$data = compact('catalog', 'periods', 'zone', 'item', 'period', 'mine', 'joined', 'count', 'demand', 'alternatives', 'path', 'url', 'message', 'ready');
		$data['nonce'] = $session['pb_nonce'];
		$data['invite'] = HTTP_SERVER . $url;
		$data['header'] = $this->load->controller('common/header');
		$data['footer'] = $this->load->controller('common/footer');
		$this->response->addHeader('Cache-Control: private, no-store');
		$this->response->setOutput($this->load->view('extension/poolbuy/poolbuy/nearby', $data));
	}
}
