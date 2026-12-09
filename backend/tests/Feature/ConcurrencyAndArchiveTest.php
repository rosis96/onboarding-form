<?php

namespace Tests\Feature;

use Tests\TestCase;

class ConcurrencyAndArchiveTest extends TestCase
{
    public function test_record_update_accepts_the_serialized_timestamp_and_rejects_stale_ones(): void
    {
        $admin = $this->admin();
        $client = $this->makeClient()['client'];
        $contact = $client->contacts()->create(['first_name' => 'Dana', 'email' => 'dana@acme-test.example']);

        $listed = $this->actingAs($admin)->getJson("/api/v1/clients/{$client->id}/records/contacts")->json('data.0.updated_at');

        $this->patchJson("/api/v1/clients/{$client->id}/records/contacts/{$contact->id}", ['first_name' => 'Dana B', 'updated_at' => $listed])
            ->assertOk();

        $this->patchJson("/api/v1/clients/{$client->id}/records/contacts/{$contact->id}", ['first_name' => 'Dana C', 'updated_at' => '2000-01-01T00:00:00Z'])
            ->assertStatus(409)->assertJsonPath('code', 'conflict');
    }

    public function test_client_update_detects_conflicts(): void
    {
        $admin = $this->admin();
        $client = $this->makeClient()['client'];
        $current = $this->actingAs($admin)->getJson("/api/v1/clients/{$client->id}")->json('data.updated_at');

        $this->patchJson("/api/v1/clients/{$client->id}", ['industry' => 'Software', 'updated_at' => $current])->assertOk();
        $this->patchJson("/api/v1/clients/{$client->id}", ['industry' => 'Retail', 'updated_at' => '2000-01-01T00:00:00Z'])->assertStatus(409);
    }

    public function test_archived_clients_remain_viewable_and_restorable(): void
    {
        $admin = $this->admin();
        $client = $this->makeClient()['client'];
        $this->actingAs($admin)->deleteJson("/api/v1/clients/{$client->id}")->assertSuccessful();

        $this->getJson("/api/v1/clients/{$client->id}")->assertOk()->assertJsonPath('data.id', $client->id);
        $this->getJson("/api/v1/clients/{$client->id}/activity?action=client")->assertOk();
        $this->postJson("/api/v1/clients/{$client->id}/restore")->assertOk()->assertJsonPath('data.deleted_at', null);
    }

    public function test_messaging_profile_permissions_are_stored_on_the_profile(): void
    {
        $client = $this->makeClient()['client'];

        $this->actingAs($this->admin())->postJson("/api/v1/clients/{$client->id}/records/messaging-profiles", [
            'name' => 'Default',
            'permissions' => ['mention_competitors' => false],
        ])->assertCreated()->assertJsonPath('data.permissions.mention_competitors', false);
    }
}
