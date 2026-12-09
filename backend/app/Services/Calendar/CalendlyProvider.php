<?php

namespace App\Services\Calendar;

use App\Models\CalendarConnection;
use RuntimeException;

/**
 * Calendly API v2. Supports OAuth (when an OAuth app is configured) and personal access tokens.
 */
class CalendlyProvider extends OAuthProvider
{
    private const API = 'https://api.calendly.com';

    public function key(): string
    {
        return 'calendly';
    }

    public function label(): string
    {
        return 'Calendly';
    }

    public function supportsPersonalToken(): bool
    {
        return true;
    }

    protected function authorizeEndpoint(): string
    {
        return 'https://auth.calendly.com/oauth/authorize';
    }

    protected function tokenEndpoint(): string
    {
        return 'https://auth.calendly.com/oauth/token';
    }

    protected function scopes(): array
    {
        return [];
    }

    public function authorizationUrl(string $state, string $redirectUri): string
    {
        // Calendly scopes are granted by app configuration; omit the scope parameter.
        return str_replace('&scope=', '', parent::authorizationUrl($state, $redirectUri));
    }

    /**
     * Store a personal access token (encrypted). The token is verified before the connection is marked verified.
     */
    public function storePersonalToken(CalendarConnection $connection, string $token): void
    {
        $connection->credentials = ['type' => 'personal_token', 'access_token' => trim($token)];
        $connection->credential_hint = '…'.substr(trim($token), -4);
        $connection->connection_method = 'personal_token';
        $connection->token_expires_at = null;
        $connection->save();
    }

    public function test(CalendarConnection $connection): array
    {
        $response = $this->api($connection)->get(self::API.'/users/me');
        if (! $response->successful()) {
            return ['ok' => false, 'message' => $response->status() === 401 ? 'Calendly rejected the credentials.' : "Calendly returned HTTP {$response->status()}."];
        }
        $resource = $response->json('resource') ?? [];
        $credentials = $connection->credentials ?? [];
        $credentials['user_uri'] = $resource['uri'] ?? null;
        $credentials['organization'] = $resource['current_organization'] ?? ($credentials['organization'] ?? null);
        $connection->credentials = $credentials;
        $connection->booking_url = $connection->booking_url ?: ($resource['scheduling_url'] ?? null);

        return [
            'ok' => true,
            'account_email' => $resource['email'] ?? null,
            'account_name' => $resource['name'] ?? null,
            'external_account_id' => $resource['uri'] ?? null,
            'message' => 'Connected to Calendly.',
        ];
    }

    public function eventTypes(CalendarConnection $connection): array
    {
        $userUri = $connection->credentials['user_uri'] ?? null;
        if (! $userUri) {
            $result = $this->test($connection);
            if (! $result['ok']) {
                throw new RuntimeException($result['message']);
            }
            $userUri = $connection->credentials['user_uri'] ?? null;
        }

        $types = [];
        $url = self::API.'/event_types';
        $query = ['user' => $userUri, 'count' => 100];
        for ($page = 0; $page < 10 && $url; $page++) {
            $response = $this->api($connection)->get($url, $query);
            if (! $response->successful()) {
                throw new RuntimeException("Calendly returned HTTP {$response->status()} while listing event types.");
            }
            foreach ($response->json('collection') ?? [] as $type) {
                $types[] = [
                    'external_id' => (string) $type['uri'],
                    'name' => (string) ($type['name'] ?? 'Untitled event'),
                    'duration_minutes' => isset($type['duration']) ? (int) $type['duration'] : null,
                    'booking_url' => $type['scheduling_url'] ?? null,
                    'is_active' => (bool) ($type['active'] ?? true),
                    'metadata' => ['kind' => $type['kind'] ?? null, 'type' => $type['type'] ?? null, 'slug' => $type['slug'] ?? null],
                ];
            }
            $url = $response->json('pagination.next_page');
            $query = [];
        }

        return $types;
    }
}
