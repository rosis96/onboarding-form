<?php

namespace App\Services\Calendar;

use App\Models\CalendarConnection;
use RuntimeException;

/**
 * Google Calendar (read-only). Lists calendars the account can access; used for routing and availability context.
 */
class GoogleCalendarProvider extends OAuthProvider
{
    public function key(): string
    {
        return 'google';
    }

    public function label(): string
    {
        return 'Google Calendar';
    }

    protected function authorizeEndpoint(): string
    {
        return 'https://accounts.google.com/o/oauth2/v2/auth';
    }

    protected function tokenEndpoint(): string
    {
        return 'https://oauth2.googleapis.com/token';
    }

    protected function scopes(): array
    {
        return ['openid', 'email', 'https://www.googleapis.com/auth/calendar.readonly'];
    }

    protected function extraAuthorizeParams(): array
    {
        return ['access_type' => 'offline', 'prompt' => 'consent', 'include_granted_scopes' => 'true'];
    }

    public function test(CalendarConnection $connection): array
    {
        $response = $this->api($connection)->get('https://www.googleapis.com/calendar/v3/calendars/primary');
        if (! $response->successful()) {
            return ['ok' => false, 'message' => $response->status() === 401 ? 'Google rejected the credentials.' : "Google returned HTTP {$response->status()}."];
        }

        return [
            'ok' => true,
            'account_email' => $response->json('id'),
            'account_name' => $response->json('summary'),
            'external_account_id' => $response->json('id'),
            'message' => 'Connected to Google Calendar.',
        ];
    }

    public function eventTypes(CalendarConnection $connection): array
    {
        $response = $this->api($connection)->get('https://www.googleapis.com/calendar/v3/users/me/calendarList', ['maxResults' => 250, 'minAccessRole' => 'writer']);
        if (! $response->successful()) {
            throw new RuntimeException("Google returned HTTP {$response->status()} while listing calendars.");
        }

        return array_map(fn (array $calendar) => [
            'external_id' => (string) $calendar['id'],
            'name' => (string) ($calendar['summaryOverride'] ?? $calendar['summary'] ?? $calendar['id']),
            'duration_minutes' => null,
            'booking_url' => null,
            'is_active' => ! ($calendar['hidden'] ?? false),
            'metadata' => ['primary' => (bool) ($calendar['primary'] ?? false), 'time_zone' => $calendar['timeZone'] ?? null, 'access_role' => $calendar['accessRole'] ?? null],
        ], $response->json('items') ?? []);
    }
}
