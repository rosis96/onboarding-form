<?php

namespace App\Services\Exports;

use App\Models\ApprovedClaim;
use App\Models\CalendarRoutingRule;
use App\Models\CaseStudy;
use App\Models\Client;
use App\Models\EscalationContact;
use App\Models\IcpExampleCompany;
use App\Models\MeetingHost;
use App\Models\MeetingPreference;
use App\Models\MeetingScenario;
use App\Models\MessagingRestriction;
use App\Models\ReplyHandlingSetting;
use App\Models\User;
use App\Services\Calendar\CalendarService;
use App\Services\Forms\FieldTypes;
use App\Services\Forms\FormSchema;
use App\Services\ReadinessService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/**
 * Collects client data for exports. Secrets (credentials, tokens, hashes) are never included,
 * fields marked sensitive or not export-visible are excluded, and each category requires
 * the matching view permission.
 */
class ExportDataBuilder
{
    /**
     * Category => [label, permission area].
     */
    public const CATEGORIES = [
        'company' => ['Company information', 'company'],
        'contacts' => ['Contacts', 'contacts'],
        'senders' => ['Sender profiles', 'senders'],
        'infrastructure' => ['Email infrastructure & domains', 'infrastructure'],
        'services' => ['Services', 'services'],
        'icps' => ['Ideal customer profiles', 'icp'],
        'example_companies' => ['Example companies', 'icp'],
        'blocklist' => ['Blocklist', 'blocklists'],
        'case_studies' => ['Case studies', 'case_studies'],
        'messaging' => ['Messaging & value propositions', 'messaging'],
        'reply_handling' => ['Reply handling', 'reply_handling'],
        'calendars' => ['Calendars & meetings', 'calendars'],
        'qualification' => ['Meeting qualification', 'qualification'],
        'files' => ['File index', 'files'],
        'onboarding_answers' => ['Onboarding form answers', 'company'],
        'infrastructure_answers' => ['Campaign infrastructure form answers', 'infrastructure'],
        'readiness' => ['Readiness checklist', 'company'],
    ];

    /**
     * Department presets used by department-specific exports.
     */
    public const DEPARTMENTS = [
        'account_management' => ['company', 'contacts', 'senders', 'infrastructure', 'services', 'icps', 'example_companies', 'blocklist', 'case_studies', 'messaging', 'reply_handling', 'calendars', 'qualification', 'files', 'onboarding_answers', 'infrastructure_answers', 'readiness'],
        'infrastructure' => ['company', 'senders', 'infrastructure', 'blocklist', 'readiness'],
        'lead_research' => ['company', 'services', 'icps', 'example_companies', 'blocklist'],
        'copywriting' => ['company', 'services', 'icps', 'case_studies', 'messaging', 'senders'],
        'reply_handling' => ['company', 'services', 'case_studies', 'messaging', 'reply_handling', 'calendars', 'qualification'],
    ];

    /** Keys that must never appear in an export. */
    private const FORBIDDEN_KEYS = [
        'credentials', 'oauth_state_hash', 'token', 'token_hash', 'token_encrypted', 'password', 'secret', 'secrets',
        'two_factor_secret', 'two_factor_recovery_codes', 'remember_token', 'session_hash', 'otp_code_hash', 'checksum',
        'disk', 'path', 'client_id', 'source_item_uid', 'overridden_fields', 'deleted_at',
    ];

    public function __construct(private readonly CalendarService $calendars, private readonly ReadinessService $readiness) {}

    /**
     * Categories the user may export for this client.
     *
     * @param  array<int, string>  $requested
     * @return array<int, string>
     */
    public function allowedCategories(User $user, Client $client, array $requested): array
    {
        return array_values(array_filter($requested, function (string $category) use ($user, $client) {
            $area = self::CATEGORIES[$category][1] ?? null;

            return $area !== null && $user->canAccessClient($client) && ($user->hasPermission("{$area}.view"));
        }));
    }

    /**
     * @param  array<int, string>  $categories
     * @param  array{external_case_studies_only?: bool}  $options
     * @return array{client: array<string, mixed>, generated_at: string, sections: array<string, array{title: string, rows: array<int, array<string, mixed>>}>}
     */
    public function build(Client $client, array $categories, bool $includeNotes, array $options = []): array
    {
        $sections = [];
        foreach ($categories as $category) {
            $rows = $this->rows($client, $category, $options);
            $sections[$category] = ['title' => self::CATEGORIES[$category][0], 'rows' => $rows];
        }
        if ($includeNotes) {
            $sections['internal_notes'] = ['title' => 'Internal notes', 'rows' => $this->clean($client->internalNotes()->with('author:id,name')->latest()->get())];
        }

        return [
            'client' => [
                'company_name' => $client->company_name,
                'reference' => $client->reference,
                'website' => $client->website,
                'status' => $client->status,
            ],
            'generated_at' => now()->toIso8601String(),
            'sections' => $sections,
        ];
    }

    /**
     * @param  array<string, mixed>  $options
     * @return array<int, array<string, mixed>>
     */
    private function rows(Client $client, string $category, array $options): array
    {
        return match ($category) {
            'company' => [$this->sanitize(array_merge(
                $client->only(['reference', 'company_name', 'website', 'business_email', 'linkedin_url', 'industry', 'company_size', 'hq_country', 'hq_city', 'timezone', 'subsidiaries', 'primary_contact_name', 'primary_contact_email', 'status', 'target_launch_date']),
                $this->flatten('details', $client->company_details ?? []),
            ))],
            'contacts' => $this->clean($client->contacts()->orderBy('first_name')->get()),
            'senders' => $this->clean($client->senderProfiles()->with('authorizations:id,sender_profile_id,authorized_by_name,confirmed_at')->get()),
            'infrastructure' => [
                ...$this->clean($client->emailInfrastructure()->get()),
                ...array_map(fn ($r) => ['record' => 'domain'] + $r, $this->clean($client->domains()->get())),
            ],
            'services' => $this->clean($client->services()->with('outcomes', 'offers', 'icpProfiles:id,name')->orderBy('position')->get()),
            'icps' => $this->clean($client->icpProfiles()->with('industries', 'locations', 'jobTitles', 'buyingSignals', 'exclusions', 'services:id,name')->orderBy('position')->get()),
            'example_companies' => $this->clean(IcpExampleCompany::where('client_id', $client->id)->get()),
            'blocklist' => $client->blocklistEntries()->orderBy('entry_type')->limit(200000)->get(['entry_type', 'normalized_value', 'original_value', 'category', 'notes', 'is_protected', 'created_at'])
                ->map(fn ($e) => $this->sanitize($e->toArray()))->all(),
            'case_studies' => $this->clean($client->caseStudies()->with('results', 'permissions', 'services:id,name', 'icpProfiles:id,name')
                ->when(! empty($options['external_case_studies_only']), fn ($q) => $q->where('approval_status', 'approved')->whereIn('visibility', CaseStudy::EXTERNAL_VISIBILITIES))
                ->get()
                ->map(function (CaseStudy $study) use ($options) {
                    if (! empty($options['external_case_studies_only'])) {
                        $study->setRelation('results', $study->results->where('approved_for_external_use', true)->values());
                        $study->makeHidden('internal_notes');
                        if ($study->visibility === 'anonymized') {
                            $study->customer_name = null;
                            $study->customer_website = null;
                            $study->customer_linkedin_url = null;
                        }
                    }

                    return $study;
                })),
            'messaging' => [
                ...array_map(fn ($r) => ['record' => 'messaging_profile'] + $r, $this->clean($client->messagingProfiles()->get())),
                ...array_map(fn ($r) => ['record' => 'value_proposition'] + $r, $this->clean($client->valuePropositions()->get())),
                ...array_map(fn ($r) => ['record' => 'claim'] + $r, $this->clean(ApprovedClaim::where('client_id', $client->id)->get())),
                ...array_map(fn ($r) => ['record' => 'restriction'] + $r, $this->clean(MessagingRestriction::where('client_id', $client->id)->get())),
            ],
            'reply_handling' => [
                ...array_map(fn ($r) => ['record' => 'scenario'] + $r, $this->clean($client->replyScenarios()->with('template:id,key,is_essential')->orderBy('position')->get())),
                ...array_map(fn ($r) => ['record' => 'faq'] + $r, $this->clean($client->faqs()->get())),
                ...array_map(fn ($r) => ['record' => 'escalation_contact'] + $r, $this->clean(EscalationContact::where('client_id', $client->id)->get())),
                ...array_map(fn ($r) => ['record' => 'settings'] + $r, $this->clean(ReplyHandlingSetting::where('client_id', $client->id)->get())),
            ],
            'calendars' => [
                ...$client->calendarConnections()->get()->map(fn ($c) => ['record' => 'calendar'] + $this->sanitize(array_diff_key($this->calendars->present($c), ['event_types' => 1])))->all(),
                ...array_map(fn ($r) => ['record' => 'meeting_host'] + $r, $this->clean(MeetingHost::where('client_id', $client->id)->get())),
                ...array_map(fn ($r) => ['record' => 'meeting_preference'] + $r, $this->clean(MeetingPreference::where('client_id', $client->id)->get())),
                ...array_map(fn ($r) => ['record' => 'meeting_scenario'] + $r, $this->clean(MeetingScenario::where('client_id', $client->id)->get())),
                ...array_map(fn ($r) => ['record' => 'routing_rule'] + $r, $this->clean(CalendarRoutingRule::where('client_id', $client->id)->get())),
            ],
            'qualification' => $this->clean($client->qualificationRules()->get()),
            'files' => $client->files()->get(['id', 'display_name', 'category', 'mime_type', 'size', 'status', 'uploaded_by_type', 'created_at'])->map(fn ($f) => $this->sanitize($f->toArray()))->all(),
            'onboarding_answers' => $this->answers($client, 'onboarding'),
            'infrastructure_answers' => $this->answers($client, 'infrastructure'),
            'readiness' => $client->readinessItems()->orderBy('position')->get()
                ->map(fn ($i) => ['item' => $i->label, 'department' => $i->department, 'blocking' => $i->is_blocking, 'status' => $i->status, 'detail' => $i->detail, 'notes' => $i->notes])->all(),
            default => [],
        };
    }

    /**
     * Latest submitted answers with question labels. Hidden, sensitive and non-exportable fields are excluded.
     *
     * @return array<int, array<string, mixed>>
     */
    private function answers(Client $client, string $kind): array
    {
        $instance = $client->formInstances()->where('kind', $kind)->with('submission', 'templateVersion')->first();
        $revision = $instance?->submission?->revisions()->first();
        if (! $revision) {
            return [];
        }
        $schema = new FormSchema($revision->templateVersion?->schema ?? $instance->templateVersion->schema ?? []);
        $visible = $schema->visibleAnswers($revision->data ?? []);

        $rows = [];
        foreach ($schema->sections() as $section) {
            foreach ($section['fields'] ?? [] as $field) {
                if (! FieldTypes::holdsValue($field['type']) || ($field['export_visible'] ?? true) === false || in_array($field['sensitivity'] ?? 'normal', ['secret', 'restricted'], true)) {
                    continue;
                }
                if (! array_key_exists($field['key'], $visible)) {
                    continue;
                }
                $rows[] = [
                    'section' => $section['title'] ?? $section['key'],
                    'question' => $field['label'] ?? $field['key'],
                    'answer' => $this->stringify($visible[$field['key']], $field),
                ];
            }
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $field
     */
    private function stringify(mixed $value, array $field): string
    {
        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }
        if (is_array($value)) {
            if (array_is_list($value) && $value !== [] && is_array($value[0])) {
                $children = collect($field['fields'] ?? [])->keyBy('key');

                return collect($value)->map(function ($item, $i) use ($children) {
                    $parts = [];
                    foreach ($item as $k => $v) {
                        if ($k === '_id' || $v === null || $v === '' || $v === []) {
                            continue;
                        }
                        $child = $children[$k] ?? null;
                        if ($child && (($child['export_visible'] ?? true) === false || in_array($child['sensitivity'] ?? 'normal', ['secret', 'restricted'], true))) {
                            continue;
                        }
                        $parts[] = ($child['label'] ?? $k).': '.(is_array($v) ? json_encode($v, JSON_UNESCAPED_UNICODE) : (is_bool($v) ? ($v ? 'Yes' : 'No') : $v));
                    }

                    return ($i + 1).'. '.implode('; ', $parts);
                })->implode("\n");
            }
            $labels = collect($field['options'] ?? [])->pluck('label', 'value');

            return collect($value)->map(fn ($v, $k) => is_array($v) ? json_encode($v, JSON_UNESCAPED_UNICODE) : (is_string($k) ? "{$k}: {$v}" : ($labels[$v] ?? $v)))->implode(', ');
        }
        $labels = collect($field['options'] ?? [])->pluck('label', 'value');

        return (string) ($labels[(string) $value] ?? $value);
    }

    /**
     * @param  Collection<int, Model>|iterable<Model>  $models
     * @return array<int, array<string, mixed>>
     */
    private function clean(iterable $models): array
    {
        $rows = [];
        foreach ($models as $model) {
            $rows[] = $this->sanitize($model->toArray());
        }

        return $rows;
    }

    /**
     * Flatten nested data into scalar cells and strip forbidden keys.
     *
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    public function sanitize(array $row): array
    {
        $clean = [];
        foreach ($row as $key => $value) {
            if (in_array($key, self::FORBIDDEN_KEYS, true) || str_ends_with((string) $key, '_hash') || str_contains((string) $key, 'token')) {
                continue;
            }
            if (is_array($value)) {
                if (array_is_list($value)) {
                    $clean[$key] = implode('; ', array_map(fn ($v) => is_array($v) ? $this->summarize($v) : (string) $v, $value));
                } else {
                    $clean[$key] = $this->summarize($value);
                }
            } else {
                $clean[$key] = $value;
            }
        }

        return $clean;
    }

    /**
     * @param  array<string, mixed>  $value
     */
    private function summarize(array $value): string
    {
        $value = array_diff_key($value, array_flip([...self::FORBIDDEN_KEYS, 'id', 'pivot', 'created_at', 'updated_at', 'case_study_id', 'service_id', 'icp_profile_id', 'sender_profile_id', 'position', 'source']));
        if (isset($value['name']) && count($value) <= 2) {
            return (string) $value['name'];
        }
        $parts = [];
        foreach ($value as $k => $v) {
            if ($v === null || $v === '' || $v === []) {
                continue;
            }
            $parts[] = $k.': '.(is_array($v) ? json_encode($v, JSON_UNESCAPED_UNICODE) : (is_bool($v) ? ($v ? 'yes' : 'no') : $v));
        }

        return implode(', ', $parts);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function flatten(string $prefix, array $data): array
    {
        $out = [];
        foreach ($data as $key => $value) {
            $out["{$prefix}.{$key}"] = is_array($value) ? json_encode($value, JSON_UNESCAPED_UNICODE) : $value;
        }

        return $out;
    }
}
