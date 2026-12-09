<?php

namespace Tests\Feature;

use App\Models\Client;
use App\Models\ClientAccessLink;
use App\Models\Service;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class PublicFormFlowTest extends TestCase
{
    private Client $client;

    private string $token;

    private string $formId;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $template = $this->smallOnboardingTemplate();
        $made = $this->makeClient(overrides: ['onboarding_template_id' => $template->id]);
        $this->client = $made['client'];
        $this->token = $made['tokens']['onboarding'];
        $this->formId = $this->client->onboardingForm->id;
    }

    private function base(): string
    {
        return "/api/v1/public/forms/{$this->formId}";
    }

    public function test_access_tokens_are_stored_hashed_and_exchanged_for_an_http_only_cookie(): void
    {
        $link = ClientAccessLink::where('client_id', $this->client->id)->where('kind', 'onboarding')->first();
        $this->assertNotSame($this->token, $link->getRawOriginal('token_hash'));
        $this->assertSame(hash('sha256', $this->token), $link->token_hash);

        $response = $this->openForm($this->token)->assertOk()->assertJsonPath('data.form_id', $this->formId);
        $cookie = collect($response->headers->getCookies())->first(fn ($c) => $c->getName() === 'rc_fs_onboarding');
        $this->assertNotNull($cookie);
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame('strict', strtolower((string) $cookie->getSameSite()));
        $this->assertStringNotContainsString($this->token, (string) $response->getContent());
    }

    public function test_invalid_and_revoked_links_are_rejected(): void
    {
        $this->postJson('/api/v1/public/form-sessions', ['token' => str_repeat('x', 64)])->assertNotFound()->assertJsonPath('code', 'link_invalid');

        ClientAccessLink::where('client_id', $this->client->id)->update(['status' => 'revoked']);
        $this->postJson('/api/v1/public/form-sessions', ['token' => $this->token])->assertNotFound();
    }

    public function test_form_endpoints_require_a_session(): void
    {
        $this->getJson($this->base())->assertUnauthorized()->assertJsonPath('code', 'form_session_invalid');
    }

    public function test_autosave_uses_optimistic_concurrency_and_is_idempotent(): void
    {
        $this->openForm($this->token);
        $this->getJson($this->base())->assertOk()->assertJsonPath('data.lock_version', 0);

        $this->patchJson($this->base().'/answers', ['answers' => ['company_name' => 'Acme Ltd'], 'base_version' => 0, 'mutation_id' => 'm-1'])
            ->assertOk()->assertJsonPath('data.lock_version', 1);

        // Replaying the same mutation does not create a new version.
        $this->patchJson($this->base().'/answers', ['answers' => ['company_name' => 'Acme Ltd'], 'base_version' => 0, 'mutation_id' => 'm-1'])
            ->assertOk()->assertJsonPath('data.lock_version', 1);

        // A stale base version from another tab is rejected.
        $this->patchJson($this->base().'/answers', ['answers' => ['company_name' => 'Other'], 'base_version' => 0, 'mutation_id' => 'm-2'])
            ->assertStatus(409)->assertJsonPath('code', 'conflict');

        $this->getJson($this->base())->assertJsonPath('data.answers.company_name', 'Acme Ltd');
    }

    public function test_unknown_fields_are_rejected(): void
    {
        $this->openForm($this->token);
        $this->patchJson($this->base().'/answers', ['answers' => ['injected_field' => 'x'], 'base_version' => 0])->assertStatus(422);
    }

    public function test_hidden_conditional_questions_are_not_required_and_are_excluded_from_the_submission(): void
    {
        $this->openForm($this->token);
        $this->patchJson($this->base().'/answers', ['answers' => [
            'company_name' => 'Acme Ltd',
            'has_team' => 'yes',
            'team_size' => 12,
            'services' => [['_id' => '01JAAAAAAAAAAAAAAAAAAAAAAA', 'name' => 'Consulting', 'description' => 'Advisory']],
        ], 'base_version' => 0])->assertOk();

        // Switching the controlling answer hides team_size; its draft value is retained but not submitted.
        $this->patchJson($this->base().'/answers', ['answers' => ['has_team' => 'no'], 'base_version' => 1])->assertOk();
        $this->postJson($this->base().'/validate')->assertOk()->assertJsonPath('data.valid', true);

        $this->postJson($this->base().'/submit', ['lock_version' => 2])->assertOk()->assertJsonPath('data.status', 'submitted');

        $revision = $this->client->onboardingForm->submission->revisions()->first();
        $this->assertArrayNotHasKey('team_size', $revision->data);
        $this->assertSame('Acme Ltd', $revision->data['company_name']);
    }

    public function test_submission_requires_required_answers(): void
    {
        $this->openForm($this->token);
        $this->postJson($this->base().'/submit')->assertStatus(422)->assertJsonPath('code', 'validation_failed');
    }

    public function test_submission_syncs_structured_records_and_locks_the_form(): void
    {
        $this->openForm($this->token);
        $this->patchJson($this->base().'/answers', ['answers' => [
            'company_name' => 'Acme Holdings',
            'has_team' => 'no',
            'services' => [['_id' => '01JBBBBBBBBBBBBBBBBBBBBBBB', 'name' => 'Implementation', 'description' => 'Hands-on rollout']],
        ], 'base_version' => 0])->assertOk();
        $this->postJson($this->base().'/submit')->assertOk();

        $this->assertSame('Acme Holdings', $this->client->refresh()->company_name);
        $service = Service::where('client_id', $this->client->id)->first();
        $this->assertNotNull($service);
        $this->assertSame('Implementation', $service->name);
        $this->assertSame('form', $service->source);

        $this->patchJson($this->base().'/answers', ['answers' => ['company_name' => 'Changed'], 'base_version' => 1])
            ->assertStatus(423)->assertJsonPath('code', 'form_locked');
    }

    public function test_clarification_reopens_only_the_requested_question(): void
    {
        $this->openForm($this->token);
        $this->patchJson($this->base().'/answers', ['answers' => [
            'company_name' => 'Acme Ltd', 'has_team' => 'no',
            'services' => [['_id' => '01JCCCCCCCCCCCCCCCCCCCCCCC', 'name' => 'Audit']],
        ], 'base_version' => 0])->assertOk();
        $this->postJson($this->base().'/submit')->assertOk();

        $admin = $this->admin();
        $submissionId = $this->client->onboardingForm->submission->id;
        $this->actingAs($admin)->postJson("/api/v1/submissions/{$submissionId}/clarifications", [
            'items' => [['field_key' => 'company_name', 'message' => 'Please give the full legal name.']],
            'notify' => false,
        ])->assertCreated();
        $this->app['auth']->forgetGuards();

        $show = $this->getJson($this->base())->assertOk();
        $this->assertSame('changes_requested', $show->json('data.status'));
        $this->assertSame(['company_name'], $show->json('data.editable.fields'));

        $version = $show->json('data.lock_version');
        $this->patchJson($this->base().'/answers', ['answers' => ['has_team' => 'yes'], 'base_version' => $version])->assertStatus(423);
        $this->patchJson($this->base().'/answers', ['answers' => ['company_name' => 'Acme Limited'], 'base_version' => $version])->assertOk();
        $this->postJson($this->base().'/submit')->assertOk();

        $instance = $this->client->onboardingForm()->first();
        $this->assertSame('submitted', $instance->status);
        $this->assertSame('responded', $instance->clarificationRequests()->first()->status);
        $this->assertSame(2, $instance->submission->current_revision_number);
    }

    public function test_one_client_session_cannot_access_another_clients_form(): void
    {
        $other = $this->makeClient(overrides: ['company_name' => 'Other Co'])['client'];
        $this->openForm($this->token);

        $this->getJson("/api/v1/public/forms/{$other->onboardingForm->id}")->assertUnauthorized();
    }
}
