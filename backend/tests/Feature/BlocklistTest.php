<?php

namespace Tests\Feature;

use App\Models\BlocklistEntry;
use App\Services\Blocklists\BlocklistNormalizer;
use App\Services\Blocklists\BlocklistService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class BlocklistTest extends TestCase
{
    public function test_values_are_normalized_by_type(): void
    {
        $normalizer = app(BlocklistNormalizer::class);

        $this->assertSame(['type' => 'domain', 'normalized' => 'example.co.uk', 'error' => null], $normalizer->normalize('https://WWW.Example.co.uk/about?x=1'));
        $this->assertSame('jane@example.com', $normalizer->normalize(' Jane@Example.COM ')['normalized']);
        $this->assertSame('email', $normalizer->normalize('jane@example.com')['type']);
        $this->assertNotNull($normalizer->normalize('not a domain', 'domain')['error']);
        $this->assertSame('email', $normalizer->detect('notanemail@'));
        $this->assertNotNull($normalizer->normalize('notanemail@')['error']);
        $this->assertSame('company_name', $normalizer->normalize('Acme Holdings Ltd')['type']);
    }

    public function test_paste_import_previews_dedupes_and_confirms(): void
    {
        $made = $this->makeClient();
        $client = $made['client'];
        $this->actingAs($this->admin());
        $this->postJson("/api/v1/clients/{$client->id}/blocklist", ['value' => 'existing.com', 'category' => 'existing_customer'])->assertCreated();

        $preview = $this->postJson("/api/v1/clients/{$client->id}/blocklist/imports/preview", [
            'text' => "acme.com\nhttps://www.acme.com\nexisting.com\nbob@partner.io\n%%%",
            'default_category' => 'competitor',
        ])->assertOk();

        $summary = $preview->json('data.summary');
        $this->assertSame(2, $summary['valid']);
        $this->assertSame(1, $summary['duplicate_in_file']);
        $this->assertSame(1, $summary['duplicate_existing']);
        $this->assertSame(1, $summary['invalid']);
        $this->assertSame(['duplicate_in_file', 'duplicate_existing', 'invalid', 'valid', 'valid'], array_column($preview->json('data.rows'), 'status'));
        $this->assertSame(5, count($preview->json('data.rows')));

        $this->postJson("/api/v1/clients/{$client->id}/blocklist/imports/confirm", ['import_id' => $preview->json('data.import.id')])->assertOk();

        $values = BlocklistEntry::where('client_id', $client->id)->pluck('normalized_value')->sort()->values()->all();
        $this->assertSame(['acme.com', 'bob@partner.io', 'existing.com'], $values);
    }

    public function test_clients_cannot_remove_entries_added_by_the_team_or_opt_out_records(): void
    {
        Notification::fake();
        $template = $this->smallOnboardingTemplate();
        $made = $this->makeClient(overrides: ['onboarding_template_id' => $template->id]);
        $client = $made['client'];
        $service = app(BlocklistService::class);
        $teamEntry = $service->addManual($client, 'team-added.com', null, 'competitor', null, ['type' => 'user', 'id' => null, 'label' => 'Team']);
        $optOut = $service->addManual($client, 'optout@prospect.com', null, 'unsubscribed', null, ['type' => 'user', 'id' => null, 'label' => 'Team']);
        $this->assertTrue($optOut->is_protected);

        $result = $service->delete($client, [$teamEntry->id, $optOut->id], ['type' => 'client', 'id' => 'x', 'label' => 'Client'], false);

        $this->assertSame(0, $result['deleted']);
        $this->assertSame(2, BlocklistEntry::where('client_id', $client->id)->count());
    }

    public function test_lead_list_check_flags_matches(): void
    {
        $client = $this->makeClient()['client'];
        $this->actingAs($this->admin());
        $this->postJson("/api/v1/clients/{$client->id}/blocklist", ['value' => 'blocked.com', 'category' => 'competitor'])->assertCreated();

        $csv = "email,company\nceo@blocked.com,Blocked Inc\nhello@fine.org,Fine Org\n";
        $response = $this->post("/api/v1/clients/{$client->id}/blocklist/check", [
            'file' => UploadedFile::fake()->createWithContent('leads.csv', $csv),
        ])->assertCreated();

        $this->assertSame('completed', $response->json('data.status'));
        $this->assertSame(2, $response->json('data.total_rows'));
        $this->assertSame(1, $response->json('data.matched_rows'));
    }
}
