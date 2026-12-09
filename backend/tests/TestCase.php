<?php

namespace Tests;

use App\Models\Client;
use App\Models\FormTemplate;
use App\Models\User;
use App\Services\ClientService;
use App\Services\Forms\FormSchemaManager;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    /** Seed roles, settings, scenario templates, readiness checklist and default form templates. */
    protected string $seeder = DatabaseSeeder::class;

    protected bool $seed = true;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('private');
        // Requests originate from the first-party SPA (Sanctum stateful domain).
        $this->withHeaders(['Accept' => 'application/json', 'Origin' => 'http://localhost:3000', 'Referer' => 'http://localhost:3000/']);
    }

    protected function admin(string $role = 'super_admin'): User
    {
        return User::factory()->withRole($role)->create();
    }

    /**
     * Create a client through the real service (forms, links, readiness).
     *
     * @param  array<string, mixed>  $overrides
     * @return array{client: Client, links: array<string, string>, tokens: array<string, string>}
     */
    protected function makeClient(?User $creator = null, array $overrides = []): array
    {
        $creator ??= $this->admin();
        $result = app(ClientService::class)->create(array_merge([
            'company_name' => 'Acme Test Co',
            'website' => 'https://acme-test.example',
            'primary_contact_name' => 'Pat Client',
            'primary_contact_email' => 'pat@acme-test.example',
        ], $overrides), $creator);

        $tokens = [];
        foreach ($result['links'] as $kind => $url) {
            $tokens[$kind] = basename(parse_url($url, PHP_URL_PATH));
        }

        return ['client' => $result['client'], 'links' => $result['links'], 'tokens' => $tokens];
    }

    /**
     * A small published onboarding template used to exercise the form engine.
     */
    protected function smallOnboardingTemplate(): FormTemplate
    {
        $template = app(FormSchemaManager::class)->createTemplate('Test onboarding', 'onboarding', [
            'title' => 'Test onboarding',
            'settings' => ['confirmation_title' => 'Thanks', 'confirmation_message' => 'Received.'],
            'sections' => [
                [
                    'key' => 'company',
                    'title' => 'Company',
                    'fields' => [
                        ['key' => 'company_name', 'type' => 'short_text', 'label' => 'Company name', 'required' => true, 'entity_mapping' => ['entity' => 'client', 'attribute' => 'company_name']],
                        ['key' => 'has_team', 'type' => 'yes_no', 'label' => 'Do you have a sales team?', 'required' => true],
                        ['key' => 'team_size', 'type' => 'number', 'label' => 'Team size', 'required' => true, 'conditions' => ['logic' => 'and', 'rules' => [['field' => 'has_team', 'operator' => 'equals', 'value' => 'yes']]]],
                    ],
                ],
                [
                    'key' => 'services',
                    'title' => 'Services',
                    'fields' => [
                        ['key' => 'services', 'type' => 'repeatable_group', 'label' => 'Services', 'validation' => ['min_items' => 1, 'max_items' => 5], 'entity_mapping' => ['entity' => 'services'], 'fields' => [
                            ['key' => 'name', 'type' => 'short_text', 'label' => 'Service name', 'required' => true, 'entity_mapping' => ['attribute' => 'name']],
                            ['key' => 'description', 'type' => 'long_text', 'label' => 'Description', 'entity_mapping' => ['attribute' => 'description']],
                        ]],
                    ],
                ],
            ],
        ], null, null, true);
        $template->forceFill(['is_default' => false])->save();

        return $template;
    }

    /**
     * Exchange a link token for a form session cookie; subsequent requests carry it.
     */
    protected function openForm(string $token): TestResponse
    {
        $response = $this->postJson('/api/v1/public/form-sessions', ['token' => $token]);
        $this->withCredentials();
        foreach ($response->headers->getCookies() as $cookie) {
            $this->withUnencryptedCookie($cookie->getName(), (string) $cookie->getValue());
        }

        return $response;
    }
}
