<?php

namespace App\Services\Calendar;

use App\Models\CalendarConnection;
use App\Models\IntegrationSetting;
use RuntimeException;

/**
 * Microsoft 365 / Outlook calendars through Microsoft Graph (read-only).
 */
class MicrosoftCalendarProvider extends OAuthProvider
{
    private const GRAPH = 'https://graph.microsoft.com/v1.0';

    public function key(): string
    {
        return 'microsoft';
    }

    public function label(): string
    {
        return 'Microsoft Outlook';
    }

    private function tenant(): string
    {
        $config = IntegrationSetting::where('provider', 'microsoft')->value('config');
        $config = is_string($config) ? json_decode($config, true) : $config;

        return preg_replace('/[^A-Za-z0-9.\-]/', '', (string) (($config['tenant'] ?? null) ?: config('services.microsoft.tenant', 'common'))) ?: 'common';
    }

    protected function authorizeEndpoint(): string
    {
        return "https://login.microsoftonline.com/{$this->tenant()}/oauth2/v2.0/authorize";
    }

    protected function tokenEndpoint(): string
    {
        return "https://login.microsoftonline.com/{$this->tenant()}/oauth2/v2.0/token";
    }

    protected function scopes(): array
    {
        return ['offline_access', 'User.Read', 'Calendars.Read'];
    }

    protected function extraAuthorizeParams(): array
    {
        return ['response_mode' => 'query', 'prompt' => 'select_account'];
    }

    public function test(CalendarConnection $connection): array
    {
        $response = $this->api($connection)->get(self::GRAPH.'/me', ['$select' => 'id,displayName,mail,userPrincipalName']);
        if (! $response->successful()) {
            return ['ok' => false, 'message' => $response->status() === 401 ? 'Microsoft rejected the credentials.' : "Microsoft Graph returned HTTP {$response->status()}."];
        }

        return [
            'ok' => true,
            'account_email' => $response->json('mail') ?? $response->json('userPrincipalName'),
            'account_name' => $response->json('displayName'),
            'external_account_id' => $response->json('id'),
            'message' => 'Connected to Microsoft Outlook.',
        ];
    }

    public function eventTypes(CalendarConnection $connection): array
    {
        $response = $this->api($connection)->get(self::GRAPH.'/me/calendars', ['$top' => 100, '$select' => 'id,name,isDefaultCalendar,canEdit,owner']);
        if (! $response->successful()) {
            throw new RuntimeException("Microsoft Graph returned HTTP {$response->status()} while listing calendars.");
        }

        return array_map(fn (array $calendar) => [
            'external_id' => (string) $calendar['id'],
            'name' => (string) ($calendar['name'] ?? 'Calendar'),
            'duration_minutes' => null,
            'booking_url' => null,
            'is_active' => true,
            'metadata' => ['default' => (bool) ($calendar['isDefaultCalendar'] ?? false), 'can_edit' => (bool) ($calendar['canEdit'] ?? false), 'owner' => $calendar['owner']['address'] ?? null],
        ], $response->json('value') ?? []);
    }
}
