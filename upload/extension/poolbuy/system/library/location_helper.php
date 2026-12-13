<?php
namespace Opencart\System\Library\Extension\Poolbuy;

/**
 * Class LocationHelper
 *
 * Centralized server-side helper for PoolBuy Header Location Selector:
 * - Strict validation and sanitization of the pb_loc cookie
 * - Safe fallback to "India" on tampering, invalid JSON, or unknown entities
 * - Cached resolution of Indian zones/states from OpenCart database
 *
 * @package Opencart\System\Library\Extension\Poolbuy
 */
class LocationHelper {
    public const DEFAULT_LOCATION = [
        'type'  => 'country',
        'name'  => 'India',
        'state' => '',
        'v'     => 1,
        'label' => 'India'
    ];

    public const MAX_COOKIE_LEN = 200;

    /**
     * Validates and parses the pb_loc cookie strictly.
     * Never trusts raw client input.
     *
     * @param string $rawCookie
     * @return array{type: string, name: string, state: string, v: int, label: string}
     */
    public static function validateLocationCookie(string $rawCookie): array {
        $raw = trim($rawCookie);
        if ($raw === '' || strlen($raw) > self::MAX_COOKIE_LEN) {
            return self::DEFAULT_LOCATION;
        }

        // URL-decode if needed
        if (strpos($raw, '%') !== false) {
            $raw = urldecode($raw);
        }

        // Decode HTML entities if OpenCart Request clean() ran htmlspecialchars on $_COOKIE
        if (strpos($raw, '&quot;') !== false || strpos($raw, '&#039;') !== false || strpos($raw, '&amp;') !== false) {
            $raw = html_entity_decode($raw, ENT_QUOTES, 'UTF-8');
        }

        $data = json_decode($raw, true);
        if (!is_array($data) || empty($data['name']) || !isset($data['type'])) {
            return self::DEFAULT_LOCATION;
        }

        $type = (string)($data['type'] ?? '');
        $name = trim((string)($data['name'] ?? ''));
        $state = trim((string)($data['state'] ?? ''));
        $version = (int)($data['v'] ?? 0);

        if ($version !== 1) {
            return self::DEFAULT_LOCATION;
        }

        $allowedTypes = ['country', 'city', 'state', 'pincode'];
        if (!in_array($type, $allowedTypes, true)) {
            return self::DEFAULT_LOCATION;
        }

        // Sanitize strings: reject tags, control characters, scripts
        $cleanName = strip_tags($name);
        $cleanState = strip_tags($state);

        if ($cleanName !== $name || $cleanState !== $state) {
            return self::DEFAULT_LOCATION;
        }

        if (mb_strlen($cleanName) > 60 || mb_strlen($cleanState) > 60) {
            return self::DEFAULT_LOCATION;
        }

        if ($type === 'country') {
            return self::DEFAULT_LOCATION;
        }

        if ($type === 'pincode') {
            // Must be 6 digits (non-zero leading), optionally followed by (District/Area)
            if (!preg_match('/^[1-9][0-9]{5}(\s*\([a-zA-Z\s\-\.]{2,30}\))?$/', $cleanName)) {
                return self::DEFAULT_LOCATION;
            }
            return [
                'type'  => 'pincode',
                'name'  => $cleanName,
                'state' => htmlspecialchars($cleanState, ENT_QUOTES, 'UTF-8'),
                'v'     => 1,
                'label' => htmlspecialchars($cleanName, ENT_QUOTES, 'UTF-8')
            ];
        }

        if ($type === 'state') {
            // Valid state name check: allow letters, spaces, hyphens, ampersands
            if (!preg_match('/^[a-zA-Z\s\-\&]{2,50}$/', $cleanName)) {
                return self::DEFAULT_LOCATION;
            }
            return [
                'type'  => 'state',
                'name'  => htmlspecialchars($cleanName, ENT_QUOTES, 'UTF-8'),
                'state' => htmlspecialchars($cleanName, ENT_QUOTES, 'UTF-8'),
                'v'     => 1,
                'label' => htmlspecialchars($cleanName, ENT_QUOTES, 'UTF-8')
            ];
        }

        if ($type === 'city') {
            // Valid city name: allow unicode letters, spaces, hyphens, periods, apostrophes
            if (!preg_match('/^[\p{L}\p{M}\s\-\.\'\(\)]{2,50}$/u', $cleanName)) {
                return self::DEFAULT_LOCATION;
            }
            return [
                'type'  => 'city',
                'name'  => htmlspecialchars($cleanName, ENT_QUOTES, 'UTF-8'),
                'state' => htmlspecialchars($cleanState, ENT_QUOTES, 'UTF-8'),
                'v'     => 1,
                'label' => htmlspecialchars($cleanName, ENT_QUOTES, 'UTF-8')
            ];
        }

        return self::DEFAULT_LOCATION;
    }

    /**
     * Resolves Indian zones from OpenCart cache or database.
     * Ensures all 28 states and 8 UTs (including missing Jharkhand) are available.
     *
     * @param object $db
     * @param object $cache
     * @return array<int, array{zone_id: int, code: string, name: string}>
     */
    public static function getIndianZones(object $db, object $cache): array {
        $cacheKey = 'pb.indian_zones';
        $zones = $cache->get($cacheKey);

        if (!empty($zones) && is_array($zones)) {
            return $zones;
        }

        $query = $db->query("SELECT z.zone_id, z.code, zd.name FROM `" . DB_PREFIX . "zone` z JOIN `" . DB_PREFIX . "zone_description` zd ON (z.zone_id = zd.zone_id) WHERE z.country_id = 99 AND zd.language_id = 1 AND z.status = 1 ORDER BY zd.name ASC");

        $zones = [];
        $hasJharkhand = false;

        foreach ($query->rows as $row) {
            $name = (string)$row['name'];
            $code = (string)$row['code'];

            // Normalize stock typo: Davan -> Daman
            if ($row['zone_id'] == 1481) {
                $name = 'Dadra and Nagar Haveli and Daman and Diu';
            }

            if ($code === 'JH' || stripos($name, 'Jharkhand') !== false) {
                $hasJharkhand = true;
            }

            $zones[] = [
                'zone_id' => (int)$row['zone_id'],
                'code'    => $code,
                'name'    => $name
            ];
        }

        // Add Jharkhand if missing in stock database
        if (!$hasJharkhand) {
            $zones[] = [
                'zone_id' => 9991, // Synthetic safe zone ID for complete state coverage
                'code'    => 'JH',
                'name'    => 'Jharkhand'
            ];
            usort($zones, fn($a, $b) => strcmp($a['name'], $b['name']));
        }

        $cache->set($cacheKey, $zones);
        return $zones;
    }
}
