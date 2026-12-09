<?php

namespace App\Services\Calendar;

use App\Models\CalendarConnection;

/**
 * Contract for a calendar/booking provider. Implementations must make real API calls:
 * a connection is only marked verified when the provider confirms the credentials.
 */
interface CalendarProvider
{
    public function key(): string;

    public function label(): string;

    /** Whether the application-level OAuth client is configured. */
    public function isConfigured(): bool;

    public function supportsOAuth(): bool;

    public function supportsPersonalToken(): bool;

    public function authorizationUrl(string $state, string $redirectUri): string;

    /**
     * Exchange an authorization code and store encrypted credentials on the connection.
     */
    public function exchangeCode(CalendarConnection $connection, string $code, string $redirectUri): void;

    /**
     * Verify the stored credentials against the provider.
     *
     * @return array{ok: bool, account_email?: string|null, account_name?: string|null, external_account_id?: string|null, message: string}
     */
    public function test(CalendarConnection $connection): array;

    /**
     * Fetch bookable event types or calendars from the provider.
     *
     * @return array<int, array{external_id: string, name: string, duration_minutes: int|null, booking_url: string|null, is_active: bool, metadata: array<string, mixed>}>
     */
    public function eventTypes(CalendarConnection $connection): array;
}
