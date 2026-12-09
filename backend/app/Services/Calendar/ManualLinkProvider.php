<?php

namespace App\Services\Calendar;

use App\Models\CalendarConnection;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

/**
 * A booking link entered manually (any scheduling tool). Testing only confirms the URL is reachable;
 * it is never reported as an authenticated integration.
 */
class ManualLinkProvider implements CalendarProvider
{
    public function key(): string
    {
        return 'manual';
    }

    public function label(): string
    {
        return 'Booking link';
    }

    public function isConfigured(): bool
    {
        return true;
    }

    public function supportsOAuth(): bool
    {
        return false;
    }

    public function supportsPersonalToken(): bool
    {
        return false;
    }

    public function authorizationUrl(string $state, string $redirectUri): string
    {
        throw new RuntimeException('Booking links do not use OAuth.');
    }

    public function exchangeCode(CalendarConnection $connection, string $code, string $redirectUri): void
    {
        throw new RuntimeException('Booking links do not use OAuth.');
    }

    public function test(CalendarConnection $connection): array
    {
        $url = (string) $connection->booking_url;
        if (! self::isSafeUrl($url)) {
            return ['ok' => false, 'message' => 'Enter a valid public https:// booking link.'];
        }

        try {
            $response = Http::withHeaders(['User-Agent' => 'RevcadenceClientOS/1.0 (+link-check)'])
                ->timeout(10)->withOptions(['allow_redirects' => ['max' => 3]])->get($url);
        } catch (Throwable) {
            return ['ok' => false, 'message' => 'The booking link could not be reached.'];
        }

        return $response->successful()
            ? ['ok' => true, 'message' => 'The booking link is reachable. Availability is not checked for manual links.']
            : ['ok' => false, 'message' => "The booking link returned HTTP {$response->status()}."];
    }

    public function eventTypes(CalendarConnection $connection): array
    {
        return [];
    }

    /**
     * Rejects non-https URLs and hosts that resolve to private or reserved addresses (SSRF protection).
     */
    public static function isSafeUrl(string $url): bool
    {
        $parts = parse_url($url);
        if (! $parts || ($parts['scheme'] ?? '') !== 'https' || empty($parts['host']) || isset($parts['user'])) {
            return false;
        }
        $records = @dns_get_record($parts['host'], DNS_A | DNS_AAAA) ?: [];
        if ($records === []) {
            return false;
        }
        foreach ($records as $record) {
            $ip = $record['ip'] ?? $record['ipv6'] ?? null;
            if (! $ip || filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                return false;
            }
        }

        return true;
    }
}
