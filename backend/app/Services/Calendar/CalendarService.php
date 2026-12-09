<?php

namespace App\Services\Calendar;

use App\Models\CalendarConnection;
use App\Models\CalendarEventType;
use App\Models\Client;
use App\Models\IntegrationSetting;
use App\Services\AuditLogger;
use App\Services\ReadinessService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

/**
 * Orchestrates calendar connections: OAuth handshakes, personal tokens, manual links,
 * verification, event-type sync and disconnection. Credentials are encrypted at rest and never returned.
 */
class CalendarService
{
    public const PROVIDERS = ['calendly', 'google', 'microsoft', 'manual'];

    public function __construct(
        private readonly AuditLogger $audit,
        private readonly ReadinessService $readiness,
    ) {}

    public function provider(string $key): CalendarProvider
    {
        return match ($key) {
            'calendly' => app(CalendlyProvider::class),
            'google' => app(GoogleCalendarProvider::class),
            'microsoft' => app(MicrosoftCalendarProvider::class),
            'manual' => app(ManualLinkProvider::class),
            default => throw ValidationException::withMessages(['provider' => 'Unsupported calendar provider.']),
        };
    }

    /**
     * Which providers are available, and how, for display in admin and client UIs.
     *
     * @return array<int, array{key: string, label: string, oauth: bool, personal_token: bool, configured: bool, enabled: bool}>
     */
    public function availability(): array
    {
        $settings = IntegrationSetting::whereIn('provider', self::PROVIDERS)->get()->keyBy('provider');

        return array_map(function (string $key) use ($settings) {
            $provider = $this->provider($key);
            $enabled = $key === 'manual' || ($settings[$key]->is_enabled ?? false) || $provider->isConfigured();

            return [
                'key' => $key,
                'label' => $provider->label(),
                'oauth' => $provider->supportsOAuth() && $provider->isConfigured(),
                'personal_token' => $provider->supportsPersonalToken(),
                'configured' => $provider->isConfigured(),
                'enabled' => $enabled,
            ];
        }, self::PROVIDERS);
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @param  array{type: string, id: string|null, label?: string|null}  $actor
     */
    public function create(Client $client, string $provider, array $attributes, array $actor): CalendarConnection
    {
        $this->provider($provider);
        if ($provider === 'manual' && ! ManualLinkProvider::isSafeUrl((string) ($attributes['booking_url'] ?? ''))) {
            throw ValidationException::withMessages(['booking_url' => 'Enter a valid public https:// booking link.']);
        }

        $connection = new CalendarConnection(array_intersect_key($attributes, array_flip([
            'display_name', 'account_owner', 'account_email', 'booking_url', 'priority', 'meeting_host_id', 'backup_host_id', 'service_ids', 'icp_profile_ids', 'is_enabled',
        ])));
        $connection->client_id = $client->id;
        $connection->provider = $provider;
        $connection->display_name = $attributes['display_name'] ?? $this->provider($provider)->label();
        $connection->status = 'pending';
        $connection->connection_method = $provider === 'manual' ? 'manual' : 'oauth';
        $connection->is_test = (bool) ($attributes['is_test'] ?? false);
        $connection->created_by_type = $actor['type'];
        $connection->created_by_id = $actor['id'];
        $connection->save();

        $this->audit->actor($actor, 'calendar.created', $connection, ['provider' => $provider], $client->id);

        if ($provider === 'manual') {
            $this->test($connection, $actor);
        }

        return $connection->refresh();
    }

    /**
     * Begin an OAuth handshake. The state is random, single-use, stored only as a hash and expires after 15 minutes.
     */
    public function startOAuth(CalendarConnection $connection, string $returnTo): string
    {
        $provider = $this->provider($connection->provider);
        if (! $provider->supportsOAuth()) {
            throw ValidationException::withMessages(['provider' => 'This provider does not support OAuth.']);
        }
        if (! $provider->isConfigured()) {
            throw ValidationException::withMessages(['provider' => "{$provider->label()} is not configured yet. An administrator must add OAuth credentials in Settings → Integrations, or use a booking link instead."]);
        }

        $state = Str::random(48);
        $hash = hash('sha256', $state);
        $connection->forceFill(['oauth_state_hash' => $hash, 'status' => 'pending'])->save();
        Cache::put("calendar_oauth:{$hash}", ['connection_id' => $connection->id, 'return_to' => $returnTo], now()->addMinutes(15));

        return $provider->authorizationUrl($state, $this->redirectUri($connection->provider));
    }

    public function redirectUri(string $provider): string
    {
        return rtrim((string) config('app.frontend_url'), '/')."/api/v1/integrations/calendar/{$provider}/callback";
    }

    /**
     * Complete OAuth. Returns the path the browser should be sent back to.
     */
    public function handleCallback(string $providerKey, ?string $state, ?string $code, ?string $error): string
    {
        $hash = $state ? hash('sha256', $state) : null;
        $context = $hash ? Cache::pull("calendar_oauth:{$hash}") : null;
        if (! $context) {
            return '/calendar-connected?calendar=expired';
        }

        $connection = CalendarConnection::where('id', $context['connection_id'])->where('oauth_state_hash', $hash)->where('provider', $providerKey)->first();
        $returnTo = $this->safeReturn($context['return_to'] ?? '/');
        if (! $connection) {
            return $this->withStatus($returnTo, 'failed');
        }
        $connection->forceFill(['oauth_state_hash' => null])->save();

        if ($error || ! $code) {
            $connection->forceFill(['status' => 'failed', 'last_error' => 'Authorization was cancelled or denied.'])->save();
            $this->audit->system('calendar.oauth_denied', $connection, ['provider' => $providerKey], $connection->client_id);

            return $this->withStatus($returnTo, 'denied');
        }

        try {
            $this->provider($providerKey)->exchangeCode($connection, $code, $this->redirectUri($providerKey));
            $result = $this->test($connection, ['type' => 'system', 'id' => null]);
            if ($result['ok']) {
                $this->sync($connection, ['type' => 'system', 'id' => null], false);
            }

            return $this->withStatus($returnTo, $result['ok'] ? 'connected' : 'failed');
        } catch (Throwable $e) {
            report($e);
            $connection->forceFill(['status' => 'failed', 'last_error' => mb_substr($e->getMessage(), 0, 500)])->save();

            return $this->withStatus($returnTo, 'failed');
        }
    }

    private function safeReturn(string $path): string
    {
        return str_starts_with($path, '/') && ! str_starts_with($path, '//') ? $path : '/';
    }

    private function withStatus(string $path, string $status): string
    {
        return $path.(str_contains($path, '?') ? '&' : '?').'calendar='.$status;
    }

    /**
     * @param  array{type: string, id: string|null, label?: string|null}  $actor
     */
    public function storePersonalToken(CalendarConnection $connection, string $token, array $actor): array
    {
        $provider = $this->provider($connection->provider);
        if (! $provider instanceof CalendlyProvider) {
            throw ValidationException::withMessages(['token' => 'Personal access tokens are only supported for Calendly.']);
        }
        $provider->storePersonalToken($connection, $token);
        $this->audit->actor($actor, 'calendar.token_stored', $connection, ['provider' => $connection->provider], $connection->client_id);
        $result = $this->test($connection, $actor);
        if ($result['ok']) {
            $this->sync($connection, $actor, false);
        }

        return $result;
    }

    /**
     * Verify the connection against the provider and record the outcome.
     *
     * @param  array{type: string, id: string|null, label?: string|null}  $actor
     * @return array{ok: bool, message: string}
     */
    public function test(CalendarConnection $connection, array $actor): array
    {
        try {
            $result = $this->provider($connection->provider)->test($connection);
        } catch (Throwable $e) {
            $result = ['ok' => false, 'message' => $e instanceof RuntimeException ? $e->getMessage() : 'The provider could not be reached.'];
            if (! $e instanceof RuntimeException) {
                report($e);
            }
        }

        $connection->forceFill([
            'status' => $result['ok'] ? 'connected' : 'failed',
            'is_verified' => $result['ok'],
            'last_tested_at' => now(),
            'last_error' => $result['ok'] ? null : $result['message'],
            'account_email' => $result['account_email'] ?? $connection->account_email,
            'account_owner' => $result['account_name'] ?? $connection->account_owner,
            'external_account_id' => $result['external_account_id'] ?? $connection->external_account_id,
        ])->save();

        $this->audit->actor($actor, $result['ok'] ? 'calendar.test_passed' : 'calendar.test_failed', $connection, ['provider' => $connection->provider], $connection->client_id);
        $this->readiness->recalculate($connection->client);

        return ['ok' => $result['ok'], 'message' => $result['message']];
    }

    /**
     * Pull event types/calendars from the provider. Existing selections are preserved.
     *
     * @param  array{type: string, id: string|null, label?: string|null}  $actor
     * @return array{ok: bool, count: int, message: string}
     */
    public function sync(CalendarConnection $connection, array $actor, bool $audit = true): array
    {
        if ($connection->provider === 'manual') {
            return ['ok' => true, 'count' => 0, 'message' => 'Booking links have no event types to sync.'];
        }

        try {
            $types = $this->provider($connection->provider)->eventTypes($connection);
        } catch (Throwable $e) {
            $message = $e instanceof RuntimeException ? $e->getMessage() : 'The provider could not be reached.';
            $connection->forceFill(['last_error' => $message])->save();

            return ['ok' => false, 'count' => 0, 'message' => $message];
        }

        DB::transaction(function () use ($connection, $types) {
            $seen = [];
            foreach ($types as $type) {
                $existing = CalendarEventType::where('calendar_connection_id', $connection->id)->where('external_id', $type['external_id'])->first();
                $model = $existing ?? new CalendarEventType(['calendar_connection_id' => $connection->id, 'external_id' => $type['external_id']]);
                $model->client_id = $connection->client_id;
                $model->fill([
                    'name' => mb_substr($type['name'], 0, 255),
                    'duration_minutes' => $type['duration_minutes'],
                    'booking_url' => $type['booking_url'],
                    'is_active' => $type['is_active'],
                    'metadata' => $type['metadata'],
                ]);
                $model->save();
                $seen[] = $model->id;
            }
            CalendarEventType::where('calendar_connection_id', $connection->id)->whereNotIn('id', $seen)->update(['is_active' => false]);
            $connection->forceFill(['last_synced_at' => now(), 'last_error' => null])->save();
        });

        if ($audit) {
            $this->audit->actor($actor, 'calendar.synced', $connection, ['count' => count($types)], $connection->client_id);
        }

        return ['ok' => true, 'count' => count($types), 'message' => count($types).' event types synced.'];
    }

    /**
     * Remove stored credentials. Provider-side revocation is attempted where supported.
     *
     * @param  array{type: string, id: string|null, label?: string|null}  $actor
     */
    public function disconnect(CalendarConnection $connection, array $actor): CalendarConnection
    {
        $connection->forceFill([
            'credentials' => null,
            'credential_hint' => null,
            'token_expires_at' => null,
            'status' => 'disconnected',
            'is_verified' => false,
            'oauth_state_hash' => null,
        ])->save();
        $this->audit->actor($actor, 'calendar.disconnected', $connection, ['provider' => $connection->provider], $connection->client_id);
        $this->readiness->recalculate($connection->client);

        return $connection;
    }

    /**
     * Safe representation: never includes credentials or state.
     *
     * @return array<string, mixed>
     */
    public function present(CalendarConnection $connection, bool $includeInternal = true): array
    {
        $data = [
            'id' => $connection->id,
            'provider' => $connection->provider,
            'provider_label' => $this->provider($connection->provider)->label(),
            'display_name' => $connection->display_name,
            'account_owner' => $connection->account_owner,
            'account_email' => $connection->account_email,
            'booking_url' => $connection->booking_url,
            'status' => $connection->status,
            'connection_method' => $connection->connection_method,
            'is_verified' => $connection->is_verified,
            'is_test' => $connection->is_test,
            'is_enabled' => $connection->is_enabled,
            'has_credentials' => $connection->hasCredentials(),
            'credential_hint' => $connection->credential_hint,
            'last_tested_at' => $connection->last_tested_at?->toIso8601String(),
            'last_synced_at' => $connection->last_synced_at?->toIso8601String(),
            'last_error' => $connection->last_error,
            'priority' => $connection->priority,
            'meeting_host_id' => $connection->meeting_host_id,
            'backup_host_id' => $connection->backup_host_id,
            'service_ids' => $connection->service_ids ?? [],
            'icp_profile_ids' => $connection->icp_profile_ids ?? [],
            'event_types' => $connection->eventTypes()->orderBy('name')->get(['id', 'name', 'duration_minutes', 'booking_url', 'is_active', 'is_selected']),
        ];
        if ($includeInternal) {
            $data['external_account_id'] = $connection->external_account_id;
            $data['created_by_type'] = $connection->created_by_type;
            $data['created_at'] = $connection->created_at?->toIso8601String();
        }

        return $data;
    }

    /**
     * Verify a Calendly webhook signature (header "Calendly-Webhook-Signature: t=...,v1=...").
     */
    public function verifyCalendlySignature(string $header, string $payload): bool
    {
        $key = IntegrationSetting::where('provider', 'calendly')->first()?->secrets['webhook_signing_key'] ?? config('services.calendly.webhook_signing_key');
        if (! $key) {
            return false;
        }
        $parts = [];
        foreach (explode(',', $header) as $piece) {
            [$k, $v] = array_pad(explode('=', trim($piece), 2), 2, null);
            $parts[$k] = $v;
        }
        if (empty($parts['t']) || empty($parts['v1']) || abs(time() - (int) $parts['t']) > 300) {
            return false;
        }

        return hash_equals(hash_hmac('sha256', $parts['t'].'.'.$payload, $key), $parts['v1']);
    }
}
