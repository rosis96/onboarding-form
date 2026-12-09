<?php

namespace App\Services\Forms;

use App\Models\ApprovedClaim;
use App\Models\CaseStudy;
use App\Models\Client;
use App\Models\ClientContact;
use App\Models\ClientDomain;
use App\Models\ClientFaq;
use App\Models\ClientReplyScenario;
use App\Models\EmailInfrastructure;
use App\Models\EscalationContact;
use App\Models\IcpExampleCompany;
use App\Models\IcpProfile;
use App\Models\MeetingHost;
use App\Models\MeetingPreference;
use App\Models\MeetingQualificationRule;
use App\Models\MeetingScenario;
use App\Models\MessagingProfile;
use App\Models\MessagingRestriction;
use App\Models\ReplyHandlingSetting;
use App\Models\ReplyScenarioTemplate;
use App\Models\SenderProfile;
use App\Models\Service;
use App\Models\UploadedFile;
use App\Models\ValueProposition;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Schema;

/**
 * Projects submitted form answers into structured relational records.
 *
 * Source-of-truth strategy (see docs/ARCHITECTURE.md):
 *  - While a form is being completed, the submission draft is authoritative for client input.
 *  - On every submission this service upserts records keyed by (client_id, source_item_uid),
 *    inside the same transaction that stores the immutable revision.
 *  - Attributes edited by administrators are listed in `overridden_fields` and never overwritten.
 *  - Items removed by the client soft-delete their form-sourced records. Admin-created records
 *    (source = "admin") are never touched by a sync.
 */
class EntitySyncService
{
    /** @var array<string, class-string<Model>> */
    private const GROUP_ENTITIES = [
        'client_contacts' => ClientContact::class,
        'escalation_contacts' => EscalationContact::class,
        'sender_profiles' => SenderProfile::class,
        'client_domains' => ClientDomain::class,
        'services' => Service::class,
        'icp_profiles' => IcpProfile::class,
        'icp_example_companies' => IcpExampleCompany::class,
        'case_studies' => CaseStudy::class,
        'value_propositions' => ValueProposition::class,
        'approved_claims' => ApprovedClaim::class,
        'messaging_restrictions' => MessagingRestriction::class,
        'client_faqs' => ClientFaq::class,
        'meeting_hosts' => MeetingHost::class,
        'meeting_preferences' => MeetingPreference::class,
        'meeting_qualification_rules' => MeetingQualificationRule::class,
        'client_reply_scenarios' => ClientReplyScenario::class,
        'meeting_scenarios' => MeetingScenario::class,
    ];

    /** @var array<string, array<string, string>> uid => [entity, id] */
    private array $uidMap = [];

    /** @var array<string, array<int, string>> entity => list of column names */
    private array $columns = [];

    /** @var array<int, string> */
    private array $authorizedSenderUids = [];

    /**
     * @param  array<string, mixed>  $answers  Visible answers of the submitted revision.
     * @return array<string, int> Count of records touched per entity.
     */
    public function sync(Client $client, FormSchema $schema, array $answers, ?string $ipAddress = null): array
    {
        $this->uidMap = [];
        $summary = [];
        $fields = $schema->mappedFields();

        // 1. Singleton mappings (client profile, infrastructure, messaging, reply settings).
        $singletons = [];
        foreach ($fields as $key => $field) {
            if ($field['type'] === 'repeatable_group' || $field['type'] === 'scenario_set') {
                continue;
            }
            $entity = $field['entity_mapping']['entity'];
            $attribute = $field['entity_mapping']['attribute'] ?? $key;
            if (array_key_exists($key, $answers)) {
                $singletons[$entity][$attribute] = ['value' => $answers[$key], 'field' => $field];
            }
        }
        foreach ($singletons as $entity => $values) {
            $summary[$entity] = $this->syncSingleton($client, $entity, $values);
        }

        // 2. Repeatable groups, in dependency order so references can resolve.
        $order = array_keys(self::GROUP_ENTITIES);
        $groups = array_filter($fields, fn ($f) => in_array($f['type'], ['repeatable_group', 'scenario_set'], true));
        uasort($groups, fn ($a, $b) => array_search($a['entity_mapping']['entity'], $order, true) <=> array_search($b['entity_mapping']['entity'], $order, true));

        // Pre-register every item uid so cross references resolve regardless of order.
        foreach ($groups as $key => $field) {
            $entity = $field['entity_mapping']['entity'];
            $class = self::GROUP_ENTITIES[$entity] ?? null;
            if (! $class) {
                continue;
            }
            foreach ($class::withTrashed()->where('client_id', $client->id)->whereNotNull('source_item_uid')->get(['id', 'source_item_uid']) as $existing) {
                $this->uidMap[$existing->source_item_uid] = [$entity, $existing->id];
            }
        }

        foreach ($groups as $key => $field) {
            $entity = $field['entity_mapping']['entity'];
            if (! isset(self::GROUP_ENTITIES[$entity])) {
                continue;
            }
            $items = is_array($answers[$key] ?? null) ? $answers[$key] : [];
            $summary[$entity] = ($summary[$entity] ?? 0) + $this->syncGroup($client, $entity, $field, $items, $answers, $ipAddress);
        }

        return $summary;
    }

    /**
     * @param  array<string, array{value: mixed, field: array<string, mixed>}>  $values
     */
    private function syncSingleton(Client $client, string $entity, array $values): int
    {
        $model = match ($entity) {
            'client' => $client,
            'email_infrastructure' => EmailInfrastructure::firstOrNew(['client_id' => $client->id]),
            'messaging_profile' => MessagingProfile::where('client_id', $client->id)->where('source', 'form')->first()
                ?? new MessagingProfile(['name' => 'Default', 'source' => 'form']),
            'reply_handling_settings' => ReplyHandlingSetting::firstOrNew(['client_id' => $client->id]),
            default => null,
        };
        if ($model === null) {
            return 0;
        }

        if ($entity !== 'client') {
            $model->client_id ??= $client->id;
        }
        if ($entity !== 'client' && ! $model->exists) {
            $model->source = 'form';
        }

        foreach ($values as $attribute => $entry) {
            $this->assign($model, $entity, $attribute, $entry['value'], $entry['field']);
        }

        if ($entity === 'client' && $model->isDirty('website')) {
            $model->website = $this->normalizeUrl($model->website);
        }

        $model->save();

        return 1;
    }

    /**
     * @param  array<string, mixed>  $group
     * @param  array<int, mixed>  $items
     * @param  array<string, mixed>  $answers
     */
    private function syncGroup(Client $client, string $entity, array $group, array $items, array $answers, ?string $ipAddress): int
    {
        /** @var class-string<Model> $class */
        $class = self::GROUP_ENTITIES[$entity];
        $childFields = [];
        foreach ($group['fields'] ?? [] as $child) {
            $childFields[$child['key']] = $child;
        }

        $keptUids = [];
        $touched = 0;
        foreach (array_values($items) as $position => $item) {
            if (! is_array($item) || empty($item['_id'])) {
                continue;
            }
            $uid = (string) $item['_id'];
            $keptUids[] = $uid;

            /** @var Model $model */
            $model = $class::withTrashed()->where('client_id', $client->id)->where('source_item_uid', $uid)->first()
                ?? new $class;
            $isNew = ! $model->exists;
            if ($isNew) {
                $model->client_id = $client->id;
                $model->source = 'form';
                $model->source_item_uid = $uid;
            }
            if (method_exists($model, 'trashed') && $model->trashed()) {
                $model->restore();
            }

            $extras = [];
            $groupType = $group['type'];
            if ($groupType === 'scenario_set') {
                $this->assignScenario($model, $entity, $item);
            } else {
                foreach ($childFields as $childKey => $child) {
                    if (! array_key_exists($childKey, $item)) {
                        continue;
                    }
                    $attribute = $child['entity_mapping']['attribute'] ?? null;
                    if ($attribute === null) {
                        continue;
                    }
                    $prefix = explode('.', $attribute, 2)[0];
                    if (str_contains($attribute, '.') && ! $this->isJsonColumn($model, $prefix)) {
                        $extras[$attribute] = ['value' => $item[$childKey], 'field' => $child];

                        continue;
                    }
                    $this->assign($model, $entity, $attribute, $item[$childKey], $child);
                }
            }

            if ($this->hasColumn($model, 'position')) {
                $model->position = $position;
            }
            $this->applyEntityDefaults($model, $entity);
            $model->save();
            $this->uidMap[$uid] = [$entity, $model->getKey()];
            $this->afterSave($client, $model, $entity, $extras, $item, $ipAddress);
            $touched++;
        }

        // Soft delete records whose source item was removed by the client.
        $class::where('client_id', $client->id)
            ->where('source', 'form')
            ->whereNotNull('source_item_uid')
            ->whereNotIn('source_item_uid', $keptUids === [] ? ['-'] : $keptUids)
            ->get()
            ->each(fn (Model $model) => $model->delete());

        return $touched;
    }

    private function assign(Model $model, string $entity, string $attribute, mixed $value, array $field): void
    {
        if (method_exists($model, 'isOverridden') && $model->isOverridden(explode('.', $attribute)[0])) {
            return;
        }

        // Range attributes: "employee_min|employee_max".
        if (str_contains($attribute, '|')) {
            [$minAttr, $maxAttr] = explode('|', $attribute, 2);
            $model->setAttribute($minAttr, is_numeric($value['min'] ?? null) ? $value['min'] : null);
            $model->setAttribute($maxAttr, is_numeric($value['max'] ?? null) ? $value['max'] : null);

            return;
        }

        // Nested JSON attributes: "answers.why_choose".
        if (str_contains($attribute, '.')) {
            [$column, $path] = explode('.', $attribute, 2);
            if (! $this->hasColumn($model, $column)) {
                return;
            }
            $data = $model->getAttribute($column) ?? [];
            Arr::set($data, $path, $this->plain($value, $field));
            $model->setAttribute($column, $data);

            return;
        }

        if (! $this->hasColumn($model, $attribute)) {
            return;
        }

        $model->setAttribute($attribute, $this->castFor($model, $attribute, $value, $field));

        if ($field['type'] === 'currency' && is_array($value) && ! empty($value['currency']) && $this->hasColumn($model, 'currency')) {
            $model->setAttribute('currency', strtoupper(substr((string) $value['currency'], 0, 3)));
        }
    }

    private function castFor(Model $model, string $attribute, mixed $value, array $field): mixed
    {
        $casts = $model->getCasts();
        $cast = $casts[$attribute] ?? null;

        if ($field['type'] === 'reference') {
            return is_array($value) ? array_values(array_filter(array_map(fn ($v) => $this->resolveUid($v), $value))) : $this->resolveUid($value);
        }

        if ($cast === 'boolean') {
            return match (true) {
                $value === 'yes', $value === true, $value === 1, $value === '1' => true,
                $value === 'no', $value === false, $value === 0, $value === '0' => false,
                default => null,
            };
        }

        if (in_array($cast, ['array', 'json'], true)) {
            return is_array($value) ? $value : ($value === null || $value === '' ? null : [$value]);
        }

        if ($field['type'] === 'currency' && is_array($value)) {
            return is_numeric($value['amount'] ?? null) ? $value['amount'] : null;
        }

        if (in_array($field['type'], ['file', 'image'], true)) {
            return is_string($value) && UploadedFile::whereKey($value)->exists() ? $value : null;
        }

        return $this->plain($value, $field);
    }

    /**
     * Convert answer values into storable scalar text.
     */
    private function plain(mixed $value, array $field): mixed
    {
        if (is_array($value)) {
            if (isset($value['amount'])) {
                return $value['amount'];
            }
            if (array_key_exists('min', $value) || array_key_exists('max', $value)) {
                return trim(($value['min'] ?? '').' – '.($value['max'] ?? ''), ' –');
            }
            $labels = $this->optionLabels($field);

            return implode(', ', array_map(fn ($v) => is_scalar($v) ? ($labels[(string) $v] ?? (string) $v) : '', $value));
        }

        if ($value === 'yes' || $value === 'no') {
            return $value;
        }

        return $value === '' ? null : $value;
    }

    /**
     * @return array<string, string>
     */
    private function optionLabels(array $field): array
    {
        $labels = [];
        foreach ($field['options'] ?? [] as $option) {
            $labels[(string) $option['value']] = (string) $option['label'];
        }

        return $labels;
    }

    private function resolveUid(mixed $uid): ?string
    {
        if (! is_string($uid)) {
            return null;
        }

        return $this->uidMap[$uid][1] ?? null;
    }

    /**
     * @param  array<string, mixed>  $item
     */
    private function assignScenario(Model $model, string $entity, array $item): void
    {
        $template = ! empty($item['template_key']) ? ReplyScenarioTemplate::where('key', $item['template_key'])->first() : null;

        $model->reply_scenario_template_id = $template?->id;
        $model->title = mb_substr((string) ($item['title'] ?? $template?->title ?? 'Custom scenario'), 0, 255);
        $model->handling_method = isset($item['handling_method']) ? mb_substr((string) $item['handling_method'], 0, 40) : null;
        $model->instructions = $item['instructions'] ?? null;
        $model->escalation_contact_text = isset($item['escalation_contact']) ? mb_substr((string) $item['escalation_contact'], 0, 255) : null;
        $model->is_custom = $template === null;

        if ($entity === 'client_reply_scenarios') {
            $model->example_message = $item['example_message'] ?? $template?->example_message;
            $model->approved_response = $item['approved_response'] ?? null;
            $model->follow_up_timing = isset($item['follow_up_timing']) ? mb_substr((string) $item['follow_up_timing'], 0, 255) : null;
            $model->service_id = $this->resolveUid($item['service'] ?? null);
            $model->icp_profile_id = $this->resolveUid($item['icp'] ?? null);
            // Opt-out handling is always enforced regardless of client preferences.
            $model->enforces_suppression = (bool) ($template?->enforces_suppression);
            if ($model->enforces_suppression) {
                $model->handling_method = 'apply_suppression';
            }
        }
    }

    private function applyEntityDefaults(Model $model, string $entity): void
    {
        if ($entity === 'case_studies' && empty($model->title)) {
            $model->title = $model->customer_name ? "{$model->customer_name} case study" : 'Untitled case study';
        }
        if ($entity === 'case_studies' && ! in_array($model->visibility, CaseStudy::VISIBILITIES, true)) {
            $model->visibility = 'pending_approval';
        }
        if ($entity === 'client_domains' && $model->domain) {
            $model->domain = $this->normalizeDomain($model->domain);
        }
        if (in_array($entity, ['value_propositions', 'meeting_qualification_rules'], true) && empty($model->name)) {
            $model->name = 'Default';
        }
        if ($entity === 'sender_profiles' && empty($model->first_name)) {
            $model->first_name = 'Unnamed';
        }
        if ($entity === 'client_contacts' && empty($model->first_name)) {
            $model->first_name = 'Unnamed';
        }
        if ($entity === 'icp_profiles' && empty($model->name)) {
            $model->name = 'Untitled ICP';
        }
        if ($entity === 'services' && empty($model->name)) {
            $model->name = 'Untitled service';
        }
    }

    /**
     * Entity-specific child records (outcomes, ICP job titles, case study permissions, ...).
     *
     * @param  array<string, array{value: mixed, field: array<string, mixed>}>  $extras
     * @param  array<string, mixed>  $item
     */
    private function afterSave(Client $client, Model $model, string $entity, array $extras, array $item, ?string $ipAddress): void
    {
        $grouped = [];
        foreach ($extras as $attribute => $entry) {
            [$prefix, $suffix] = explode('.', $attribute, 2);
            $grouped[$prefix][$suffix] = $entry;
        }

        match ($entity) {
            'services' => $this->syncServiceChildren($client, $model, $grouped),
            'icp_profiles' => $this->syncIcpChildren($client, $model, $grouped),
            'case_studies' => $this->syncCaseStudyChildren($client, $model, $grouped),
            'sender_profiles' => $this->syncSenderAuthorization($client, $model, $grouped, $ipAddress),
            default => null,
        };
    }

    /**
     * @param  array<string, array<string, array{value: mixed, field: array<string, mixed>}>>  $grouped
     */
    private function syncServiceChildren(Client $client, Model $service, array $grouped): void
    {
        /** @var Service $service */
        if (isset($grouped['outcomes'])) {
            $service->outcomes()->delete();
            foreach ($grouped['outcomes'] as $horizon => $entry) {
                $text = $this->plain($entry['value'], $entry['field']);
                if (is_string($text) && trim($text) !== '') {
                    $service->outcomes()->create(['client_id' => $client->id, 'horizon' => $horizon, 'description' => $text]);
                }
            }
        }
        if (isset($grouped['offers'])) {
            foreach ($grouped['offers'] as $type => $entry) {
                $value = $entry['value'];
                $active = in_array($value, ['yes', true], true) || (is_string($value) && ! in_array($value, ['', 'no'], true));
                $service->offers()->updateOrCreate(
                    ['service_id' => $service->id, 'type' => $type],
                    ['client_id' => $client->id, 'is_active' => $active, 'description' => is_string($value) && ! in_array($value, ['yes', 'no'], true) ? $value : null],
                );
            }
        }
        if (isset($grouped['relations']['icp_profiles'])) {
            $ids = array_filter(array_map(fn ($uid) => $this->resolveUid($uid), (array) $grouped['relations']['icp_profiles']['value']));
            $service->icpProfiles()->sync($ids);
        }
    }

    /**
     * @param  array<string, array<string, array{value: mixed, field: array<string, mixed>}>>  $grouped
     */
    private function syncIcpChildren(Client $client, Model $icp, array $grouped): void
    {
        /** @var IcpProfile $icp */
        $list = fn (mixed $value): array => array_values(array_filter(array_map(
            fn ($v) => is_scalar($v) ? trim((string) $v) : null,
            is_array($value) ? $value : preg_split('/[\n,;]+/', (string) $value),
        )));

        $base = ['client_id' => $client->id];
        if (isset($grouped['industries'])) {
            $icp->industries()->delete();
            foreach ($grouped['industries'] as $type => $entry) {
                foreach ($list($entry['value']) as $name) {
                    $icp->industries()->create($base + ['name' => mb_substr($name, 0, 255), 'type' => $type]);
                }
            }
        }
        if (isset($grouped['locations'])) {
            $icp->locations()->delete();
            foreach ($grouped['locations'] as $type => $entry) {
                $included = ! str_starts_with($type, 'exclude_');
                foreach ($list($entry['value']) as $value) {
                    $icp->locations()->create($base + ['type' => str_replace('exclude_', '', $type), 'value' => mb_substr($value, 0, 255), 'is_included' => $included]);
                }
            }
        }
        if (isset($grouped['job_titles'])) {
            $icp->jobTitles()->delete();
            foreach ($grouped['job_titles'] as $category => $entry) {
                foreach ($list($entry['value']) as $title) {
                    $icp->jobTitles()->create($base + ['title' => mb_substr($title, 0, 255), 'category' => $category]);
                }
            }
        }
        if (isset($grouped['buying_signals'])) {
            $icp->buyingSignals()->delete();
            foreach ($grouped['buying_signals'] as $entry) {
                foreach ($list($entry['value']) as $signal) {
                    $icp->buyingSignals()->create($base + ['signal' => mb_substr($signal, 0, 255)]);
                }
            }
        }
        if (isset($grouped['exclusions'])) {
            $icp->exclusions()->delete();
            foreach ($grouped['exclusions'] as $type => $entry) {
                foreach ($list($entry['value']) as $value) {
                    $icp->exclusions()->create($base + ['type' => $type, 'value' => mb_substr($value, 0, 500)]);
                }
            }
        }
        if (isset($grouped['relations']['services'])) {
            $ids = array_filter(array_map(fn ($uid) => $this->resolveUid($uid), (array) $grouped['relations']['services']['value']));
            $icp->services()->syncWithoutDetaching($ids);
        }
    }

    /**
     * @param  array<string, array<string, array{value: mixed, field: array<string, mixed>}>>  $grouped
     */
    private function syncCaseStudyChildren(Client $client, Model $caseStudy, array $grouped): void
    {
        /** @var CaseStudy $caseStudy */
        if (isset($grouped['permissions'])) {
            $flags = [];
            foreach ($grouped['permissions'] as $flag => $entry) {
                $flags[$flag] = in_array($entry['value'], ['yes', true, 1, '1'], true);
            }
            $caseStudy->permissions()->updateOrCreate(['case_study_id' => $caseStudy->id], ['client_id' => $client->id] + $flags);
        } elseif (! $caseStudy->permissions()->exists()) {
            $caseStudy->permissions()->create(['client_id' => $client->id]);
        }

        if (isset($grouped['results'])) {
            // Client-supplied results are stored as unapproved claims; they never become
            // approved marketing claims without explicit internal approval.
            $caseStudy->results()->where('approved_for_external_use', false)->delete();
            foreach ($grouped['results'] as $metric => $entry) {
                $text = $this->plain($entry['value'], $entry['field']);
                if (is_string($text) && trim($text) !== '') {
                    $caseStudy->results()->create([
                        'client_id' => $client->id,
                        'metric_type' => $metric,
                        'description' => $text,
                        'is_estimate' => false,
                        'approved_for_external_use' => false,
                    ]);
                }
            }
        }

        if (isset($grouped['relations']['services'])) {
            $ids = array_filter(array_map(fn ($uid) => $this->resolveUid($uid), (array) $grouped['relations']['services']['value']));
            $caseStudy->services()->sync($ids);
        }
        if (isset($grouped['relations']['icp_profiles'])) {
            $ids = array_filter(array_map(fn ($uid) => $this->resolveUid($uid), (array) $grouped['relations']['icp_profiles']['value']));
            $caseStudy->icpProfiles()->sync($ids);
        }
    }

    /**
     * Record the client's explicit authorization to use a sender identity.
     *
     * @param  array<string, array<string, array{value: mixed, field: array<string, mixed>}>>  $grouped
     */
    private function syncSenderAuthorization(Client $client, Model $sender, array $grouped, ?string $ipAddress): void
    {
        /** @var SenderProfile $sender */
        $confirmed = $grouped['authorization']['confirmed']['value'] ?? null;
        if ($confirmed !== true && $confirmed !== 'yes') {
            return;
        }
        if ($sender->authorizations()->whereNull('revoked_at')->exists()) {
            return;
        }

        $by = $grouped['authorization']['confirmed_by']['value'] ?? $client->primary_contact_name ?? 'Client contact';
        $sender->authorizations()->create([
            'client_id' => $client->id,
            'authorized_by_name' => mb_substr((string) $by, 0, 255),
            'authorized_by_email' => $client->primary_contact_email,
            'statement' => $grouped['authorization']['confirmed']['field']['label']
                ?? 'The client confirmed this person authorized Revcadence to use their identity for outreach.',
            'source' => 'client_form',
            'ip_address' => $ipAddress,
            'confirmed_at' => now(),
        ]);
    }

    private function hasColumn(Model $model, string $column): bool
    {
        $table = $model->getTable();
        $this->columns[$table] ??= Schema::getColumnListing($table);

        return in_array($column, $this->columns[$table], true);
    }

    private function isJsonColumn(Model $model, string $column): bool
    {
        return $this->hasColumn($model, $column) && in_array($model->getCasts()[$column] ?? null, ['array', 'json'], true);
    }

    public function normalizeDomain(string $value): string
    {
        $value = strtolower(trim($value));
        $value = preg_replace('#^[a-z]+://#', '', $value) ?? $value;
        $value = preg_replace('#[/?\#].*$#', '', $value) ?? $value;
        $value = preg_replace('/^www\./', '', $value) ?? $value;

        return rtrim($value, '.');
    }

    private function normalizeUrl(?string $value): ?string
    {
        if ($value === null || trim($value) === '') {
            return null;
        }

        return preg_match('#^https?://#i', $value) ? $value : 'https://'.$value;
    }
}
