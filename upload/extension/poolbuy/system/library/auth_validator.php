<?php
namespace Opencart\System\Library\Extension\Poolbuy;

/**
 * Class AuthValidator
 *
 * Centralized, strict validation logic for PoolBuy authentication:
 * - Indian GSTIN format and base-36 checksum verification
 * - Indian 10-digit mobile number validation (+91, starting with 6-9)
 * - Indian 6-digit postal pincode validation (non-zero leading)
 * - Safe relative redirect verification preventing open-redirect attacks
 *
 * @package Opencart\System\Library\Extension\Poolbuy
 */
class AuthValidator {
    /**
     * Validates Indian GSTIN (15 alphanumeric characters)
     *
     * @param string $gstin
     * @return array{valid: bool, error: string|null, gstin: string}
     */
    public static function validateGstin(string $gstin): array {
        $gstin = strtoupper(trim($gstin));

        if (empty($gstin)) {
            return ['valid' => false, 'error' => 'GSTIN cannot be empty', 'gstin' => ''];
        }

        if (strlen($gstin) !== 15) {
            return ['valid' => false, 'error' => 'GSTIN must be exactly 15 characters', 'gstin' => $gstin];
        }

        // Regex format: 2 state digits, 10 PAN chars (5 letters, 4 digits, 1 letter), 1 entity digit/char, 'Z', 1 checksum char
        if (!preg_match('/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/', $gstin)) {
            return ['valid' => false, 'error' => 'Invalid GSTIN format (expected 2-digit state + 10-char PAN + 1-char entity + Z + check digit)', 'gstin' => $gstin];
        }

        // State code check (01 to 38, or 97 for Other Territory)
        $stateCode = (int)substr($gstin, 0, 2);
        if (($stateCode < 1 || $stateCode > 38) && $stateCode !== 97) {
            return ['valid' => false, 'error' => 'Invalid Indian State Code in GSTIN (must be 01 to 38 or 97)', 'gstin' => $gstin];
        }

        // Base-36 Checksum verification
        $chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        $sum = 0;
        for ($i = 0; $i < 14; $i++) {
            $c = $gstin[$i];
            $val = strpos($chars, $c);
            if ($val === false) {
                return ['valid' => false, 'error' => 'Invalid character in GSTIN', 'gstin' => $gstin];
            }
            $factor = ($i % 2 === 0) ? 1 : 2;
            $prod = $val * $factor;
            $sum += (int)floor($prod / 36) + ($prod % 36);
        }

        $checkIndex = (36 - ($sum % 36)) % 36;
        $expectedCheckChar = $chars[$checkIndex];

        if ($gstin[14] !== $expectedCheckChar) {
            return ['valid' => false, 'error' => 'Invalid GSTIN checksum character (format verified only)', 'gstin' => $gstin];
        }

        return ['valid' => true, 'error' => null, 'gstin' => $gstin];
    }

    /**
     * Validates Indian Mobile Number
     * Must be 10 digits starting with 6, 7, 8, or 9 (with optional +91, 91, or 0 prefix)
     *
     * @param string $mobile
     * @return array{valid: bool, error: string|null, mobile: string}
     */
    public static function validateMobile(string $mobile): array {
        $clean = preg_replace('/[\s\-\(\)\.]/', '', trim($mobile));

        if (empty($clean)) {
            return ['valid' => false, 'error' => 'Mobile number cannot be empty', 'mobile' => ''];
        }

        // Strip leading +91, 91, or 0 if followed by 10 digits
        if (str_starts_with($clean, '+91') && strlen($clean) === 13) {
            $clean = substr($clean, 3);
        } elseif (str_starts_with($clean, '91') && strlen($clean) === 12) {
            $clean = substr($clean, 2);
        } elseif (str_starts_with($clean, '0') && strlen($clean) === 11) {
            $clean = substr($clean, 1);
        }

        if (strlen($clean) !== 10 || !ctype_digit($clean)) {
            return ['valid' => false, 'error' => 'Mobile number must be a 10-digit number', 'mobile' => $clean];
        }

        if (!in_array($clean[0], ['6', '7', '8', '9'], true)) {
            return ['valid' => false, 'error' => 'Mobile number must start with 6, 7, 8, or 9', 'mobile' => $clean];
        }

        return ['valid' => true, 'error' => null, 'mobile' => $clean];
    }

    /**
     * Validates Indian Postal Pincode (6 digits, non-zero starting)
     *
     * @param string $pincode
     * @return array{valid: bool, error: string|null, pincode: string}
     */
    public static function validatePincode(string $pincode): array {
        $clean = trim($pincode);

        if (empty($clean)) {
            return ['valid' => false, 'error' => 'Pincode cannot be empty', 'pincode' => ''];
        }

        if (!preg_match('/^[1-9][0-9]{5}$/', $clean)) {
            return ['valid' => false, 'error' => 'Pincode must be exactly 6 digits and cannot start with 0', 'pincode' => $clean];
        }

        return ['valid' => true, 'error' => null, 'pincode' => $clean];
    }

    /**
     * Checks if redirect URL is safe (same-site relative or same-host absolute, blocking open-redirects)
     *
     * @param string $redirect
     * @param string $baseUrl Store base URL (e.g. http://localhost/)
     * @return bool
     */
    public static function isSafeRedirect(string $redirect, string $baseUrl = ''): bool {
        $redirect = trim($redirect);

        if (empty($redirect)) {
            return false;
        }

        // Disallow dangerous URI schemes and protocol tricks
        if (preg_match('/[\r\n\t\0]/', $redirect)) {
            return false;
        }

        $lower = strtolower($redirect);
        if (str_starts_with($lower, 'javascript:') || str_starts_with($lower, 'data:') || str_starts_with($lower, 'vbscript:')) {
            return false;
        }

        // Disallow protocol-relative URLs (e.g. //evil.com or \/evil.com)
        if (str_starts_with($redirect, '//') || str_starts_with($redirect, '\\\\') || str_starts_with($redirect, '/\\')) {
            return false;
        }

        // Relative path starting with index.php or single slash
        if (str_starts_with($redirect, 'index.php') || (str_starts_with($redirect, '/') && !str_starts_with($redirect, '//'))) {
            return true;
        }

        // Absolute URL: verify host matches current base host
        if (str_starts_with($redirect, 'http://') || str_starts_with($redirect, 'https://')) {
            $parsedRedirect = parse_url($redirect);
            $parsedBase = !empty($baseUrl) ? parse_url($baseUrl) : [];

            if (empty($parsedRedirect['host'])) {
                return false;
            }

            $redirectHost = strtolower($parsedRedirect['host']);
            $baseHost = !empty($parsedBase['host']) ? strtolower($parsedBase['host']) : ($_SERVER['HTTP_HOST'] ?? 'localhost');

            // Strip port if present
            $redirectHost = explode(':', $redirectHost)[0];
            $baseHost = explode(':', $baseHost)[0];

            return ($redirectHost === $baseHost);
        }

        return false;
    }
}
