<?php

namespace App\Services\Blocklists;

/**
 * Detects and normalizes blocklist values.
 *
 * - Emails: trimmed, lower-cased (plus-addressing preserved, it may identify a different person).
 * - Websites/domains: protocol, credentials, port, path, query and "www." removed; IDN converted
 *   to ASCII; reduced to the registrable root domain unless subdomain rules are explicitly kept.
 * - LinkedIn URLs: canonical "linkedin.com/company/<slug>" or "linkedin.com/in/<slug>".
 * - Company names: case, punctuation and common legal suffixes ignored for matching.
 */
class BlocklistNormalizer
{
    public const TYPES = ['company_name', 'domain', 'subdomain', 'email', 'linkedin_company', 'linkedin_profile'];

    public const CATEGORIES = [
        'existing_customer' => 'Existing customers',
        'previous_customer' => 'Previous customers',
        'active_opportunity' => 'Active sales opportunities',
        'competitor' => 'Competitors',
        'partner' => 'Strategic partners',
        'employee' => 'Internal employees',
        'previously_contacted' => 'Previously contacted prospects',
        'unsubscribed' => 'Unsubscribed contacts',
        'do_not_contact' => 'Do-not-contact companies',
        'other' => 'Other exclusions',
    ];

    /** Common multi-label public suffixes (subset of the Public Suffix List). */
    private const MULTI_PART_SUFFIXES = [
        'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'ltd.uk', 'plc.uk', 'me.uk', 'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
        'co.nz', 'org.nz', 'co.za', 'org.za', 'com.br', 'com.mx', 'com.ar', 'com.co', 'co.in', 'firm.in', 'net.in', 'org.in',
        'co.jp', 'ne.jp', 'or.jp', 'com.sg', 'com.hk', 'com.cn', 'com.tw', 'co.kr', 'com.my', 'com.ph', 'co.id', 'co.il',
        'com.tr', 'com.pl', 'com.es', 'co.at', 'or.at', 'com.ng', 'com.eg', 'com.sa', 'com.pk', 'co.th', 'com.vn', 'com.ua',
    ];

    private const LEGAL_SUFFIXES = [
        'incorporated', 'inc', 'llc', 'l.l.c', 'ltd', 'limited', 'corp', 'corporation', 'co', 'company', 'gmbh', 'ag', 'sa',
        'sas', 'sarl', 'bv', 'nv', 'plc', 'pty', 'pte', 'srl', 'spa', 'oy', 'ab', 'as', 'aps', 'kk', 'llp', 'lp', 'pc',
    ];

    /**
     * @return array{type: string|null, normalized: string|null, error: string|null}
     */
    public function normalize(string $raw, ?string $forcedType = null, bool $preserveSubdomains = false): array
    {
        $value = trim(preg_replace('/\s+/u', ' ', $raw) ?? '', " \t\n\r\0\x0B\"'<>;");
        if ($value === '') {
            return ['type' => null, 'normalized' => null, 'error' => 'Empty value'];
        }
        if (mb_strlen($value) > 1000) {
            return ['type' => null, 'normalized' => null, 'error' => 'Value is too long'];
        }

        $type = $forcedType && $forcedType !== 'auto' ? $forcedType : $this->detect($value);

        return match ($type) {
            'email' => $this->email($value),
            'linkedin_company', 'linkedin_profile' => $this->linkedin($value, $type),
            'domain', 'subdomain', 'website' => $this->domain($value, $preserveSubdomains || $type === 'subdomain'),
            'company_name' => $this->company($value),
            default => ['type' => null, 'normalized' => null, 'error' => 'Unsupported entry type'],
        };
    }

    public function detect(string $value): string
    {
        $lower = mb_strtolower($value);
        if (str_contains($lower, 'linkedin.com/')) {
            return str_contains($lower, '/in/') || str_contains($lower, '/pub/') ? 'linkedin_profile' : 'linkedin_company';
        }
        // Anything shaped like an address (a single @, no spaces) is validated as an email, so typos are flagged as invalid.
        if (preg_match('/^[^@\s]*@[^@\s]*$/', $value)) {
            return 'email';
        }
        if (preg_match('#^(https?://)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?\#].*)?$#i', $value) && ! str_contains($value, ' ')) {
            return 'domain';
        }

        return 'company_name';
    }

    /**
     * @return array{type: string|null, normalized: string|null, error: string|null}
     */
    private function email(string $value): array
    {
        $email = mb_strtolower(preg_replace('/^mailto:/i', '', $value) ?? $value);
        [$local, $domain] = array_pad(explode('@', $email, 2), 2, '');
        $asciiDomain = $this->toAscii($domain);
        $email = $local.'@'.$asciiDomain;

        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return ['type' => 'email', 'normalized' => null, 'error' => 'Invalid email address'];
        }

        return ['type' => 'email', 'normalized' => $email, 'error' => null];
    }

    /**
     * @return array{type: string|null, normalized: string|null, error: string|null}
     */
    private function linkedin(string $value, string $type): array
    {
        $url = mb_strtolower($value);
        $url = preg_replace('#^https?://#', '', $url) ?? $url;
        $url = preg_replace('#^([a-z]{2,3}\.)?(www\.)?linkedin\.com#', 'linkedin.com', $url) ?? $url;
        $url = preg_replace('#[?\#].*$#', '', $url) ?? $url;
        $parts = array_values(array_filter(explode('/', $url)));

        if (count($parts) < 3 || $parts[0] !== 'linkedin.com') {
            return ['type' => $type, 'normalized' => null, 'error' => 'Invalid LinkedIn URL'];
        }

        $segment = $parts[1];
        $slug = rawurldecode($parts[2]);
        $detected = in_array($segment, ['in', 'pub'], true) ? 'linkedin_profile' : (in_array($segment, ['company', 'school', 'showcase'], true) ? 'linkedin_company' : null);
        if ($detected === null || $slug === '') {
            return ['type' => $type, 'normalized' => null, 'error' => 'Unrecognized LinkedIn URL'];
        }

        return ['type' => $detected, 'normalized' => "linkedin.com/{$segment}/{$slug}", 'error' => null];
    }

    /**
     * @return array{type: string|null, normalized: string|null, error: string|null}
     */
    private function domain(string $value, bool $preserveSubdomains): array
    {
        $host = mb_strtolower($value);
        $host = preg_replace('#^[a-z][a-z0-9+.-]*://#', '', $host) ?? $host;
        $host = preg_replace('#^[^@/]*@#', '', $host) ?? $host;
        $host = preg_replace('#[/?\#].*$#', '', $host) ?? $host;
        $host = preg_replace('#:\d+$#', '', $host) ?? $host;
        $host = rtrim($host, '.');
        $host = preg_replace('/^www\d*\./', '', $host) ?? $host;
        $host = $this->toAscii($host);

        if (! preg_match('/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/', $host)) {
            return ['type' => 'domain', 'normalized' => null, 'error' => 'Invalid domain or website'];
        }

        $root = $this->rootDomain($host);
        if ($preserveSubdomains && $host !== $root) {
            return ['type' => 'subdomain', 'normalized' => $host, 'error' => null];
        }

        return ['type' => 'domain', 'normalized' => $root, 'error' => null];
    }

    public function rootDomain(string $host): string
    {
        $labels = explode('.', $host);
        if (count($labels) <= 2) {
            return $host;
        }
        $lastTwo = implode('.', array_slice($labels, -2));
        if (in_array($lastTwo, self::MULTI_PART_SUFFIXES, true)) {
            return implode('.', array_slice($labels, -3));
        }

        return $lastTwo;
    }

    /**
     * @return array{type: string|null, normalized: string|null, error: string|null}
     */
    private function company(string $value): array
    {
        $normalized = $this->companyKey($value);
        if (mb_strlen($normalized) < 2) {
            return ['type' => 'company_name', 'normalized' => null, 'error' => 'Company name is too short'];
        }

        return ['type' => 'company_name', 'normalized' => mb_substr($normalized, 0, 500), 'error' => null];
    }

    public function companyKey(string $value): string
    {
        $name = mb_strtolower(trim($value));
        $name = str_replace('&', ' and ', $name);
        $name = preg_replace('/[^\pL\pN\s]+/u', ' ', $name) ?? $name;
        $words = array_values(array_filter(explode(' ', $name)));
        while (count($words) > 1 && in_array(end($words), self::LEGAL_SUFFIXES, true)) {
            array_pop($words);
        }

        return implode(' ', $words);
    }

    private function toAscii(string $host): string
    {
        if ($host !== '' && function_exists('idn_to_ascii') && preg_match('/[^\x20-\x7e]/', $host)) {
            $ascii = idn_to_ascii($host, IDNA_DEFAULT, INTL_IDNA_VARIANT_UTS46);

            return $ascii !== false ? $ascii : $host;
        }

        return $host;
    }

    /**
     * Split pasted text into candidate values (line breaks, commas, tabs, semicolons).
     *
     * @return array<int, string>
     */
    public function splitPasted(string $text): array
    {
        $parts = preg_split('/[\r\n\t,;]+/', $text) ?: [];

        return array_values(array_filter(array_map('trim', $parts), fn ($v) => $v !== ''));
    }
}
