<?php

namespace Tests\Feature;

use App\Models\User;
use Tests\TestCase;

class AuthorizationTest extends TestCase
{
    public function test_read_only_users_cannot_create_clients(): void
    {
        $this->actingAs($this->admin('read_only'))
            ->postJson('/api/v1/clients', ['company_name' => 'Blocked Co'])
            ->assertForbidden()
            ->assertJsonPath('code', 'forbidden');
    }

    public function test_account_managers_only_see_assigned_clients(): void
    {
        $manager = User::factory()->withRole('account_manager')->create();
        $other = User::factory()->withRole('account_manager')->create();
        $assigned = $this->makeClient(overrides: ['company_name' => 'Assigned Co', 'account_manager_id' => $manager->id])['client'];
        $unassigned = $this->makeClient(overrides: ['company_name' => 'Hidden Co', 'account_manager_id' => $other->id])['client'];

        $this->actingAs($manager);
        $names = collect($this->getJson('/api/v1/clients')->assertOk()->json('data'))->pluck('company_name');

        $this->assertTrue($names->contains('Assigned Co'));
        $this->assertFalse($names->contains('Hidden Co'));
        $this->getJson("/api/v1/clients/{$assigned->id}")->assertOk();
        $this->getJson("/api/v1/clients/{$unassigned->id}")->assertForbidden();
    }

    public function test_area_permissions_are_enforced_on_record_endpoints(): void
    {
        $client = $this->makeClient()['client'];
        $researcher = $this->admin('lead_research');
        $client->assignments()->create(['user_id' => $researcher->id, 'role' => 'lead_research']);

        $this->actingAs($researcher);
        $this->getJson("/api/v1/clients/{$client->id}/records/icps")->assertOk();
        $this->postJson("/api/v1/clients/{$client->id}/records/reply-scenarios", ['title' => 'Not allowed'])->assertForbidden();
    }

    public function test_super_admin_can_view_every_client(): void
    {
        $client = $this->makeClient()['client'];

        $this->actingAs($this->admin())->getJson("/api/v1/clients/{$client->id}")->assertOk()->assertJsonPath('data.company_name', 'Acme Test Co');
    }
}
