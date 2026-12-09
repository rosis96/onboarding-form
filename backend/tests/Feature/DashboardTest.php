<?php

namespace Tests\Feature;

use App\Models\User;
use Tests\TestCase;

class DashboardTest extends TestCase
{
    public function test_dashboard_metrics_are_computed_from_visible_clients_only(): void
    {
        $manager = User::factory()->withRole('account_manager')->create();
        $this->makeClient(overrides: ['company_name' => 'Mine', 'account_manager_id' => $manager->id]);
        $this->makeClient(overrides: ['company_name' => 'Not mine']);

        $this->actingAs($manager)->getJson('/api/v1/dashboard?range=all')
            ->assertOk()
            ->assertJsonPath('data.totals.clients', 1)
            ->assertJsonPath('data.connected_calendars', 0);

        $this->actingAs($this->admin())->getJson('/api/v1/dashboard?range=all')->assertJsonPath('data.totals.clients', 2);
    }

    public function test_cross_client_record_listing_respects_area_permissions(): void
    {
        $client = $this->makeClient()['client'];
        $client->contacts()->create(['first_name' => 'Dana', 'email' => 'dana@acme-test.example']);
        $writer = $this->admin('copywriting');
        $client->assignments()->create(['user_id' => $writer->id, 'role' => 'copywriting']);

        $this->actingAs($this->admin())->getJson('/api/v1/records/contacts')->assertOk()->assertJsonPath('meta.total', 2);
        $this->actingAs($writer)->getJson('/api/v1/records/reply-scenarios')->assertForbidden();
        $this->actingAs($writer)->getJson('/api/v1/records/services')->assertOk();
    }
}
