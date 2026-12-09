<?php

namespace App\Services\Calendar;

use App\Models\CalendarConnection;
use App\Models\IntegrationSetting;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Shared OAuth 2.0 authorization-code + refresh-token handling.
 */
abstract class OAuthProvider implements CalendarProvider
{
    abstract protected function authorizeEndpoint(): string;

    abstract protected function tokenEndpoint(): string;

    /**
     * @return array<int, string>
     */
    abstract protected function scopes(): array;

    /**
     * Provider-specific extra authorize parameters.
     *
     * @return array<string, string>
     */
    protected function extraAuthorizeParams(): array
    {
        return [];
    }

    /**
     * Client credentials, preferring encrypted values saved in Settings over environment configuration.
     *
     * @return array{client_id: string|null, client_secret: string|null}
     */
    protected function clientCredentials(): array
    {
        $setting = IntegrationSetting::where('provider', $this->key())->first();
        $secrets = $setting?->secrets ?? [];
        $config = $setting?->config ?? [];

        return [
            'client_id' => $config['client_id'] ?? config("services.{$this->key()}.client_id"),
            'client_secret' => $secrets['client_secret'] ?? config("services.{$this->key()}.client_secret"),
        ];
    }

    public function isConfigured(): bool
    {
        $credentials = $this->clientCredentials();

        return ! empty($credentials['client_id']) && ! empty($credentials['client_secret']);
    }

    public function supportsOAuth(): bool
    {
        return true;
    }

    public function supportsPersonalToken(): bool
    {
        return false;
    }

    public function authorizationUrl(string $state, string $redirectUri): string
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException("{$this->label()} is not configured. Add OAuth client credentials in Settings → Integrations.");
        }

        return $this->authorizeEndpoint().'?'.http_build_query([
            'client_id' => $this->clientCredentials()['client_id'],
            'response_type' => 'code',
            'redirect_uri' => $redirectUri,
            'scope' => implode(' ', $this->scopes()),
            'state' => $state,
        ] + $this->extraAuthorizeParams());
    }

    public function exchangeCode(CalendarConnection $connection, string $code, string $redirectUri): void
    {
        $credentials = $this->clientCredentials();
        $response = Http::asForm()->acceptJson()->timeout(20)->post($this->tokenEndpoint(), [
            'grant_type' => 'authorization_code',
            'code' => $code,
            'redirect_uri' => $redirectUri,
            'client_id' => $credentials['client_id'],
            'client_secret' => $credentials['client_secret'],
        ]);
        $this->storeTokens($connection, $response);
    }

    protected function storeTokens(CalendarConnection $connection, Response $response): void
    {
        if (! $response->successful() || ! $response->json('access_token')) {
            throw new RuntimeException("{$this->label()} rejected the authorization (HTTP {$response->status()}).");
        }

        $existing = $connection->credentials ?? [];
        $connection->credentials = [
            'type' => 'oauth',
            'access_token' => $response->json('access_token'),
            'refresh_token' => $response->json('refresh_token') ?? ($existing['refresh_token'] ?? null),
            'owner' => $response->json('owner') ?? ($existing['owner'] ?? null),
            'organization' => $response->json('organization') ?? ($existing['organization'] ?? null),
        ];
        $connection->token_expires_at = $response->json('expires_in') ? now()->addSeconds((int) $response->json('expires_in') - 60) : null;
        $connection->scopes = array_values(array_filter(explode(' ', (string) ($response->json('scope') ?? implode(' ', $this->scopes())))));
        $connection->credential_hint = '…'.substr((string) $response->json('access_token'), -4);
        $connection->connection_method = 'oauth';
        $connection->save();
    }

    /**
     * A valid access token, refreshing it when it has expired.
     */
    protected function accessToken(CalendarConnection $connection): string
    {
        $credentials = $connection->credentials ?? [];
        if (empty($credentials['access_token'])) {
            throw new RuntimeException('This calendar has no stored credentials. Reconnect it.');
        }
        if (($credentials['type'] ?? 'oauth') === 'oauth' && $connection->token_expires_at && $connection->token_expires_at->isPast()) {
            if (empty($credentials['refresh_token'])) {
                throw new RuntimeException('The calendar authorization has expired. Reconnect it.');
            }
            $client = $this->clientCredentials();
            $response = Http::asForm()->acceptJson()->timeout(20)->post($this->tokenEndpoint(), [
                'grant_type' => 'refresh_token',
                'refresh_token' => $credentials['refresh_token'],
                'client_id' => $client['client_id'],
                'client_secret' => $client['client_secret'],
            ]);
            $this->storeTokens($connection, $response);
            $credentials = $connection->credentials;
        }

        return (string) $credentials['access_token'];
    }

    protected function api(CalendarConnection $connection): PendingRequest
    {
        return Http::withToken($this->accessToken($connection))->acceptJson()->timeout(20)->retry(2, 300, throw: false);
    }
}
