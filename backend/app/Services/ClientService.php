<?php

namespace App\Services;

use App\Models\Client;
use App\Models\ClientFormInstance;
use App\Models\FormTemplate;
use App\Models\User;
use App\Services\Forms\AnswerService;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ClientService
{
    public function __construct(
        private readonly AccessLinkService $links,
        private readonly ReadinessService $readiness,
        private readonly AuditLogger $audit,
        private readonly AnswerService $answers,
    ) {}

    /**
     * Create a client with its workspace, two form instances, two secure links and a readiness checklist.
     *
     * @param  array<string, mixed>  $data
     * @return array{client: Client, links: array<string, string>}
     */
    public function create(array $data, User $user): array
    {
        return DB::transaction(function () use ($data, $user) {
            $onboardingTemplate = $this->resolveTemplate($data['onboarding_template_id'] ?? null, 'onboarding');
            $infrastructureTemplate = $this->resolveTemplate($data['infrastructure_template_id'] ?? null, 'infrastructure');

            $client = new Client([
                'company_name' => $data['company_name'],
                'website' => $data['website'] ?? null,
                'industry' => $data['industry'] ?? null,
                'primary_contact_name' => $data['primary_contact_name'] ?? null,
                'primary_contact_email' => $data['primary_contact_email'] ?? null,
                'account_manager_id' => $data['account_manager_id'] ?? null,
                'target_launch_date' => $data['target_launch_date'] ?? null,
                'is_demo' => (bool) ($data['is_demo'] ?? false),
            ]);
            $client->forceFill([
                'reference' => $this->nextReference(),
                'created_by' => $user->id,
                'last_activity_at' => now(),
            ])->save();

            if ($client->account_manager_id) {
                $client->assignments()->create(['user_id' => $client->account_manager_id, 'role' => 'account_manager']);
            }

            if (! empty($data['primary_contact_name']) || ! empty($data['primary_contact_email'])) {
                $name = trim((string) ($data['primary_contact_name'] ?? ''));
                [$first, $last] = array_pad(explode(' ', $name, 2), 2, null);
                $client->contacts()->create([
                    'first_name' => $first ?: 'Primary contact',
                    'last_name' => $last,
                    'email' => $data['primary_contact_email'] ?? null,
                    'is_primary' => true,
                    'roles' => ['primary'],
                    'source' => 'admin',
                ]);
            }

            if (! empty($data['internal_notes'])) {
                $client->internalNotes()->create([
                    'author_id' => $user->id,
                    'type' => 'observation',
                    'title' => 'Initial notes',
                    'body' => $data['internal_notes'],
                ]);
            }

            $plainLinks = [];
            foreach (['onboarding' => $onboardingTemplate, 'infrastructure' => $infrastructureTemplate] as $kind => $template) {
                $instance = $this->createInstance($client, $template, $kind);
                $plainLinks[$kind] = $this->links->create($instance, $user, $data['link_expires_at'] ?? null)['url'];
            }

            $client->putSetting('show_infrastructure_after_onboarding', (bool) ($data['show_infrastructure_after_onboarding'] ?? true));

            $this->readiness->initialize($client);
            $this->audit->user($user, 'client.created', $client, ['company_name' => $client->company_name, 'reference' => $client->reference]);

            return ['client' => $client->refresh(), 'links' => $plainLinks];
        });
    }

    public function createInstance(Client $client, FormTemplate $template, string $kind): ClientFormInstance
    {
        $instance = $client->formInstances()->create([
            'form_template_id' => $template->id,
            'form_template_version_id' => $template->published_version_id,
            'kind' => $kind,
            'status' => 'not_started',
        ]);
        $this->answers->submissionFor($instance);

        return $instance;
    }

    private function resolveTemplate(?string $templateId, string $kind): FormTemplate
    {
        $query = FormTemplate::where('kind', $kind)->where('status', 'active')->whereNotNull('published_version_id');
        $template = $templateId ? (clone $query)->whereKey($templateId)->first() : (clone $query)->where('is_default', true)->first();
        $template ??= $query->first();

        if (! $template) {
            throw ValidationException::withMessages([
                "{$kind}_template_id" => "No published {$kind} form template is available. Publish a template first.",
            ]);
        }

        return $template;
    }

    private function nextReference(): string
    {
        $last = Client::withTrashed()->lockForUpdate()->orderByDesc('reference')->value('reference');
        $number = $last ? ((int) substr($last, 3)) + 1 : 1001;

        return 'RC-'.str_pad((string) $number, 5, '0', STR_PAD_LEFT);
    }

    public function archive(Client $client, User $user): void
    {
        DB::transaction(function () use ($client, $user) {
            $client->forceFill(['status' => 'archived', 'archived_at' => now()])->save();
            foreach ($client->accessLinks()->where('status', 'active')->get() as $link) {
                $this->links->revoke($link, $user, 'client archived');
            }
            $client->delete();
            $this->audit->user($user, 'client.archived', $client);
        });
    }

    public function restore(Client $client, User $user): void
    {
        $client->restore();
        $client->forceFill(['archived_at' => null, 'status' => 'paused'])->save();
        $this->audit->user($user, 'client.restored', $client);
    }
}
