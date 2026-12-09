<?php

namespace Tests\Feature;

use App\Models\CalendarConnection;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CalendarIntegrationTest extends TestCase
{
    public function test_calendly_token_is_verified_against_the_provider_and_never_returned(): void
    {
        Http::fake([
            'api.calendly.com/users/me' => Http::response(['resource' => ['uri' => 'https://api.calendly.com/users/ABC', 'email' => 'host@client.example', 'name' => 'Host', 'scheduling_url' => 'https://calendly.com/host']]),
            'api.calendly.com/event_types*' => Http::response(['collection' => [['uri' => 'https://api.calendly.com/event_types/E1', 'name' => 'Intro call', 'duration' => 30, 'scheduling_url' => 'https://calendly.com/host/intro', 'active' => true]], 'pagination' => ['next_page' => null]]),
        ]);
        $client = $this->makeClient()['client'];
        $this->actingAs($this->admin());

        $connection = $this->postJson("/api/v1/clients/{$client->id}/calendars", ['provider' => 'calendly'])->assertCreated()->json('data');
        $secret = 'pat_'.str_repeat('s3cr3t', 8);
        $response = $this->postJson("/api/v1/clients/{$client->id}/calendars/{$connection['id']}/token", ['token' => $secret])->assertOk();

        $response->assertJsonPath('data.is_verified', true)->assertJsonPath('data.status', 'connected');
        $this->assertCount(1, $response->json('data.event_types'));
        $this->assertStringNotContainsString($secret, (string) $response->getContent());
        $this->assertStringNotContainsString($secret, (string) $this->getJson("/api/v1/clients/{$client->id}/calendars")->getContent());

        $raw = CalendarConnection::find($connection['id'])->getRawOriginal('credentials');
        $this->assertStringNotContainsString($secret, (string) $raw, 'Credentials must be encrypted at rest.');
    }

    public function test_rejected_credentials_are_not_reported_as_connected(): void
    {
        Http::fake(['api.calendly.com/*' => Http::response(['title' => 'Unauthenticated'], 401)]);
        $client = $this->makeClient()['client'];
        $this->actingAs($this->admin());
        $connection = $this->postJson("/api/v1/clients/{$client->id}/calendars", ['provider' => 'calendly'])->json('data');

        $this->postJson("/api/v1/clients/{$client->id}/calendars/{$connection['id']}/token", ['token' => str_repeat('x', 40)])
            ->assertStatus(422)
            ->assertJsonPath('data.is_verified', false)
            ->assertJsonPath('data.status', 'failed');
    }

    public function test_oauth_cannot_start_when_the_provider_is_not_configured(): void
    {
        config(['services.google.client_id' => null, 'services.google.client_secret' => null]);
        $client = $this->makeClient()['client'];
        $this->actingAs($this->admin());
        $connection = $this->postJson("/api/v1/clients/{$client->id}/calendars", ['provider' => 'google'])->json('data');

        $this->postJson("/api/v1/clients/{$client->id}/calendars/{$connection['id']}/connect")->assertStatus(422);
        $this->assertFalse(CalendarConnection::find($connection['id'])->is_verified);
    }

    public function test_manual_links_must_be_public_https_urls(): void
    {
        $client = $this->makeClient()['client'];
        $this->actingAs($this->admin());

        $this->postJson("/api/v1/clients/{$client->id}/calendars", ['provider' => 'manual', 'booking_url' => 'http://127.0.0.1/admin'])->assertStatus(422);
    }

    public function test_calendly_webhooks_require_a_valid_signature_and_are_deduplicated(): void
    {
        config(['services.calendly.webhook_signing_key' => 'whsec_test']);
        $payload = json_encode(['event' => 'invitee.created', 'payload' => ['uri' => 'https://api.calendly.com/invitees/1']]);
        $t = time();
        $signature = 't='.$t.',v1='.hash_hmac('sha256', $t.'.'.$payload, 'whsec_test');

        $this->call('POST', '/api/v1/webhooks/calendly', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_CALENDLY_WEBHOOK_SIGNATURE' => 't='.$t.',v1=bad'], $payload)->assertForbidden();
        $this->call('POST', '/api/v1/webhooks/calendly', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_CALENDLY_WEBHOOK_SIGNATURE' => $signature], $payload)->assertOk()->assertJsonPath('data.duplicate', false);
        $this->call('POST', '/api/v1/webhooks/calendly', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_CALENDLY_WEBHOOK_SIGNATURE' => $signature], $payload)->assertOk()->assertJsonPath('data.duplicate', true);
    }
}
