<?php

namespace App\Services\Forms;

use App\Models\Client;
use App\Models\ClientFormInstance;
use App\Models\FormAnswer;
use App\Models\FormConditionalRule;
use App\Models\FormField;
use App\Models\FormFieldOption;
use App\Models\FormSection;
use App\Models\FormTemplate;
use App\Models\FormTemplateVersion;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Owns the lifecycle of form templates and their versions.
 *
 * Source of truth for a version is its relational rows (form_sections, form_fields, ...).
 * The compiled `schema` JSON is regenerated from the normalized input on every save and is
 * what the renderer consumes. Published versions are immutable.
 */
class FormSchemaManager
{
    private const KEY_PATTERN = '/^[a-z][a-z0-9_]{0,99}$/';

    private const ENTITIES = [
        'client', 'client_contacts', 'sender_profiles', 'client_domains', 'email_infrastructure', 'services',
        'icp_profiles', 'icp_example_companies', 'case_studies', 'value_propositions', 'messaging_profile',
        'client_reply_scenarios', 'meeting_scenarios', 'client_faqs', 'escalation_contacts', 'reply_handling_settings',
        'meeting_hosts', 'meeting_preferences', 'meeting_qualification_rules', 'approved_claims', 'messaging_restrictions',
    ];

    public function __construct(private readonly AuditLogger $audit) {}

    /**
     * Validate and normalize an administrator supplied schema. Unknown keys are dropped, which
     * guarantees no executable code or markup can be smuggled into the configuration.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function normalize(array $input, string $kind): array
    {
        $errors = [];
        $sections = [];
        $topKeys = [];
        $sectionKeys = [];

        foreach (array_values($input['sections'] ?? []) as $sIndex => $section) {
            $sKey = (string) ($section['key'] ?? '');
            if (! preg_match(self::KEY_PATTERN, $sKey)) {
                $errors["sections.{$sIndex}.key"] = 'Section keys must start with a letter and contain only lowercase letters, numbers and underscores.';
            }
            if (isset($sectionKeys[$sKey])) {
                $errors["sections.{$sIndex}.key"] = "Duplicate section key \"{$sKey}\".";
            }
            $sectionKeys[$sKey] = true;

            $fields = [];
            foreach (array_values($section['fields'] ?? []) as $fIndex => $field) {
                $normalized = $this->normalizeField($field, "sections.{$sIndex}.fields.{$fIndex}", $errors, false);
                if (isset($topKeys[$normalized['key']])) {
                    $errors["sections.{$sIndex}.fields.{$fIndex}.key"] = "Duplicate field key \"{$normalized['key']}\".";
                }
                $topKeys[$normalized['key']] = true;
                $fields[] = $normalized;
            }

            $sections[] = [
                'uid' => $this->uid($section['uid'] ?? null),
                'key' => $sKey,
                'title' => $this->text($section['title'] ?? 'Untitled section', 255),
                'description' => $this->text($section['description'] ?? null, 5000),
                'conditions' => $this->normalizeConditions($section['conditions'] ?? null, "sections.{$sIndex}.conditions", $errors),
                'settings' => [
                    'optional' => (bool) ($section['settings']['optional'] ?? false),
                    'icon' => $this->text($section['settings']['icon'] ?? null, 50),
                ],
                'fields' => $fields,
            ];
        }

        if ($sections === []) {
            $errors['sections'] = 'A form requires at least one section.';
        }

        // Conditions may only reference fields that exist in the form.
        $this->assertConditionReferences($sections, array_keys($topKeys), $errors);

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return [
            'kind' => $kind,
            'title' => $this->text($input['title'] ?? null, 255),
            'description' => $this->text($input['description'] ?? null, 5000),
            'settings' => [
                'confirmation_title' => $this->text($input['settings']['confirmation_title'] ?? null, 255),
                'confirmation_message' => $this->text($input['settings']['confirmation_message'] ?? null, 5000),
                'review_intro' => $this->text($input['settings']['review_intro'] ?? null, 5000),
            ],
            'sections' => $sections,
        ];
    }

    /**
     * @param  array<string, mixed>  $field
     * @param  array<string, string>  $errors
     * @return array<string, mixed>
     */
    private function normalizeField(array $field, string $path, array &$errors, bool $nested): array
    {
        $key = (string) ($field['key'] ?? '');
        $type = (string) ($field['type'] ?? '');

        if (! preg_match(self::KEY_PATTERN, $key)) {
            $errors["{$path}.key"] = 'Field keys must start with a letter and contain only lowercase letters, numbers and underscores.';
        }
        if (! in_array($type, FieldTypes::ALL, true)) {
            $errors["{$path}.type"] = "Unsupported field type \"{$type}\".";
        }
        if ($nested && in_array($type, [...FieldTypes::GROUPS, 'integration', 'blocklist'], true)) {
            $errors["{$path}.type"] = 'Groups and secure components cannot be nested inside a repeatable group.';
        }

        $options = [];
        if (FieldTypes::hasOptions($type)) {
            foreach (array_values($field['options'] ?? []) as $oIndex => $option) {
                $value = $this->text(is_array($option) ? ($option['value'] ?? null) : $option, 255);
                if ($value === null || $value === '') {
                    $errors["{$path}.options.{$oIndex}"] = 'Options require a value.';

                    continue;
                }
                $options[] = ['value' => $value, 'label' => $this->text(is_array($option) ? ($option['label'] ?? $value) : $option, 255)];
            }
            if ($options === []) {
                $errors["{$path}.options"] = 'Choice fields require at least one option.';
            }
        }

        $children = [];
        if ($type === 'repeatable_group') {
            $childKeys = [];
            foreach (array_values($field['fields'] ?? []) as $cIndex => $child) {
                $normalizedChild = $this->normalizeField($child, "{$path}.fields.{$cIndex}", $errors, true);
                if (isset($childKeys[$normalizedChild['key']])) {
                    $errors["{$path}.fields.{$cIndex}.key"] = "Duplicate key \"{$normalizedChild['key']}\" in group.";
                }
                $childKeys[$normalizedChild['key']] = true;
                $children[] = $normalizedChild;
            }
            if ($children === []) {
                $errors["{$path}.fields"] = 'Repeatable groups require at least one field.';
            }
        }

        $validation = [];
        foreach (['min', 'max', 'min_length', 'max_length', 'min_items', 'max_items', 'max_files', 'max_size_mb'] as $rule) {
            if (isset($field['validation'][$rule]) && is_numeric($field['validation'][$rule])) {
                $validation[$rule] = $field['validation'][$rule] + 0;
            }
        }
        if (! empty($field['validation']['accept']) && is_array($field['validation']['accept'])) {
            $validation['accept'] = array_values(array_intersect(
                array_map('strtolower', $field['validation']['accept']),
                ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'csv', 'xlsx', 'docx', 'pptx', 'txt', 'zip'],
            ));
        }

        $mapping = null;
        if (! empty($field['entity_mapping']) && is_array($field['entity_mapping'])) {
            $entity = $field['entity_mapping']['entity'] ?? null;
            $attribute = $field['entity_mapping']['attribute'] ?? null;
            if ($entity !== null && ! in_array($entity, self::ENTITIES, true)) {
                $errors["{$path}.entity_mapping.entity"] = "Unknown entity \"{$entity}\".";
            }
            if ($attribute !== null && ! preg_match('/^[a-z][a-z0-9_.|]{0,99}$/', (string) $attribute)) {
                $errors["{$path}.entity_mapping.attribute"] = 'Invalid attribute mapping.';
            }
            $mapping = array_filter(['entity' => $entity, 'attribute' => $attribute], fn ($v) => $v !== null);
        }

        return [
            'uid' => $this->uid($field['uid'] ?? null),
            'key' => $key,
            'type' => $type,
            'label' => $this->text($field['label'] ?? $key, 500) ?? $key,
            'description' => $this->text($field['description'] ?? null, 5000),
            'placeholder' => $this->text($field['placeholder'] ?? null, 255),
            'example' => $this->text($field['example'] ?? null, 5000),
            'default_value' => $this->scalarOrList($field['default_value'] ?? null),
            'required' => (bool) ($field['required'] ?? false),
            'validation' => $validation === [] ? null : $validation,
            'options' => $options,
            'visibility' => ($field['visibility'] ?? 'standard') === 'advanced' ? 'advanced' : 'standard',
            'conditions' => $this->normalizeConditions($field['conditions'] ?? null, "{$path}.conditions", $errors),
            'sensitivity' => in_array($field['sensitivity'] ?? 'normal', ['normal', 'confidential', 'restricted'], true) ? ($field['sensitivity'] ?? 'normal') : 'normal',
            'export_visible' => (bool) ($field['export_visible'] ?? true),
            'departments' => array_values(array_filter(array_map(fn ($d) => $this->text($d, 50), (array) ($field['departments'] ?? [])))),
            'entity_mapping' => $mapping ?: null,
            'settings' => $this->normalizeSettings($field['settings'] ?? []),
            'archived' => (bool) ($field['archived'] ?? false),
            'fields' => $children,
        ];
    }

    /**
     * Only whitelisted, data-only settings survive normalization.
     *
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>
     */
    private function normalizeSettings(array $settings): array
    {
        $allowed = [
            'allow_other' => 'bool', 'multiple' => 'bool', 'currency' => 'string', 'item_label' => 'string',
            'add_label' => 'string', 'source_group' => 'string', 'source_label_key' => 'string', 'source' => 'string',
            'target_group' => 'string', 'content' => 'string', 'level' => 'int', 'rows' => 'int', 'suggestions' => 'list',
            'questions' => 'list', 'unit' => 'string', 'crop_aspect' => 'float', 'consent_text' => 'string',
            'providers' => 'list', 'collapsed' => 'bool', 'show_more_label' => 'string', 'duplicable' => 'bool',
            'column_map' => 'map', 'yes_label' => 'string', 'no_label' => 'string', 'include_unsure' => 'bool',
            'category_options' => 'list', 'help' => 'string',
        ];

        $clean = [];
        foreach ($allowed as $key => $type) {
            if (! array_key_exists($key, $settings)) {
                continue;
            }
            $value = $settings[$key];
            $clean[$key] = match ($type) {
                'bool' => (bool) $value,
                'int' => (int) $value,
                'float' => is_numeric($value) ? (float) $value : null,
                'string' => $this->text($value, 10000),
                'list' => array_values(array_map(fn ($v) => is_array($v) ? array_map(fn ($i) => is_scalar($i) ? $this->text($i, 2000) : null, $v) : $this->text($v, 2000), (array) $value)),
                'map' => array_map(fn ($v) => $this->text($v, 100), array_filter((array) $value, 'is_string', ARRAY_FILTER_USE_KEY)),
            };
        }

        return $clean;
    }

    /**
     * @param  array<string, string>  $errors
     * @return array<string, mixed>|null
     */
    private function normalizeConditions(mixed $conditions, string $path, array &$errors, int $depth = 0): ?array
    {
        if (! is_array($conditions) || empty($conditions['rules'])) {
            return null;
        }
        if ($depth > 3) {
            $errors[$path] = 'Conditions may be nested at most three levels deep.';

            return null;
        }

        $rules = [];
        foreach (array_values($conditions['rules']) as $index => $rule) {
            if (isset($rule['rules'])) {
                $nested = $this->normalizeConditions($rule, "{$path}.rules.{$index}", $errors, $depth + 1);
                if ($nested !== null) {
                    $rules[] = $nested;
                }

                continue;
            }
            $operator = $rule['operator'] ?? '';
            if (! in_array($operator, FieldTypes::OPERATORS, true)) {
                $errors["{$path}.rules.{$index}.operator"] = "Unsupported operator \"{$operator}\".";
            }
            if (! preg_match(self::KEY_PATTERN, (string) ($rule['field'] ?? ''))) {
                $errors["{$path}.rules.{$index}.field"] = 'Conditions must reference a field key.';
            }
            $rules[] = [
                'field' => (string) ($rule['field'] ?? ''),
                'operator' => $operator,
                'value' => $this->scalarOrList($rule['value'] ?? null),
            ];
        }

        return ['logic' => ($conditions['logic'] ?? 'and') === 'or' ? 'or' : 'and', 'rules' => $rules];
    }

    /**
     * @param  array<int, array<string, mixed>>  $sections
     * @param  array<int, string>  $topKeys
     * @param  array<string, string>  $errors
     */
    private function assertConditionReferences(array $sections, array $topKeys, array &$errors): void
    {
        $collect = function (?array $condition) use (&$collect): array {
            if ($condition === null) {
                return [];
            }
            $keys = [];
            foreach ($condition['rules'] as $rule) {
                $keys = isset($rule['rules']) ? [...$keys, ...$collect($rule)] : [...$keys, $rule['field']];
            }

            return $keys;
        };

        foreach ($sections as $section) {
            foreach ($collect($section['conditions']) as $ref) {
                if (! in_array($ref, $topKeys, true)) {
                    $errors["conditions.{$section['key']}"] = "Section \"{$section['key']}\" references unknown field \"{$ref}\".";
                }
            }
            foreach ($section['fields'] as $field) {
                foreach ($collect($field['conditions']) as $ref) {
                    if ($ref === $field['key'] || ! in_array($ref, $topKeys, true)) {
                        $errors["conditions.{$field['key']}"] = "Field \"{$field['key']}\" references an invalid field \"{$ref}\".";
                    }
                }
                $siblings = array_column($field['fields'], 'key');
                foreach ($field['fields'] as $child) {
                    foreach ($collect($child['conditions']) as $ref) {
                        if (! in_array($ref, [...$siblings, ...$topKeys], true) || $ref === $child['key']) {
                            $errors["conditions.{$field['key']}.{$child['key']}"] = "Field \"{$child['key']}\" references an invalid field \"{$ref}\".";
                        }
                    }
                }
            }
        }
    }

    private function text(mixed $value, int $max): ?string
    {
        if ($value === null || is_array($value)) {
            return null;
        }

        // Strip any markup: configuration text is rendered as plain text / safe markdown only.
        $clean = trim(strip_tags((string) $value));

        return mb_substr($clean, 0, $max);
    }

    private function scalarOrList(mixed $value): mixed
    {
        if (is_array($value)) {
            return array_values(array_filter(array_map(fn ($v) => is_scalar($v) ? $this->text($v, 1000) : null, $value), fn ($v) => $v !== null));
        }

        return is_scalar($value) ? (is_string($value) ? $this->text($value, 5000) : $value) : null;
    }

    private function uid(mixed $uid): string
    {
        return is_string($uid) && preg_match('/^[0-9A-Za-z]{26}$/', $uid) ? strtoupper($uid) : (string) Str::ulid();
    }

    // ------------------------------------------------------------------
    // Persistence & versioning
    // ------------------------------------------------------------------

    /**
     * Replace the content of a draft version with a normalized schema (transactional).
     *
     * @param  array<string, mixed>  $input
     */
    public function saveDraft(FormTemplateVersion $version, array $input, ?User $user = null): FormTemplateVersion
    {
        if (! $version->isEditable()) {
            throw ValidationException::withMessages(['version' => 'Published versions are immutable. Create a new draft to make changes.']);
        }

        $template = $version->template;
        $schema = $this->normalize($input, $template->kind);

        DB::transaction(function () use ($version, $schema) {
            $version->sections()->delete();
            FormConditionalRule::where('form_template_version_id', $version->id)->delete();
            $this->persistRows($version, $schema);
            $version->forceFill([
                'schema' => $schema,
                'schema_hash' => hash('sha256', (string) json_encode($schema)),
            ])->save();
        });

        if ($user) {
            $this->audit->user($user, 'form_template.draft_saved', $version, ['template' => $template->name, 'version' => $version->version_number]);
        }

        return $version->refresh();
    }

    /**
     * @param  array<string, mixed>  $schema
     */
    private function persistRows(FormTemplateVersion $version, array $schema): void
    {
        foreach ($schema['sections'] as $sPosition => $section) {
            $sectionModel = FormSection::create([
                'form_template_version_id' => $version->id,
                'uid' => $section['uid'],
                'key' => $section['key'],
                'title' => $section['title'],
                'description' => $section['description'],
                'position' => $sPosition,
                'conditions' => $section['conditions'],
                'settings' => $section['settings'],
            ]);
            $this->persistConditions($version, 'section', $section['key'], $section['conditions']);

            foreach ($section['fields'] as $fPosition => $field) {
                $parent = $this->persistField($version, $sectionModel, $field, $fPosition, null);
                foreach ($field['fields'] as $cPosition => $child) {
                    $this->persistField($version, $sectionModel, $child, $cPosition, $parent->id, $field['key'].'.');
                }
            }
        }
    }

    /**
     * @param  array<string, mixed>  $field
     */
    private function persistField(FormTemplateVersion $version, FormSection $section, array $field, int $position, ?string $parentId, string $keyPrefix = ''): FormField
    {
        $model = FormField::create([
            'form_template_version_id' => $version->id,
            'form_section_id' => $section->id,
            'parent_field_id' => $parentId,
            'uid' => $field['uid'],
            'key' => $field['key'],
            'type' => $field['type'],
            'label' => $field['label'],
            'description' => $field['description'],
            'placeholder' => $field['placeholder'],
            'example' => $field['example'],
            'default_value' => $field['default_value'],
            'required' => $field['required'],
            'validation' => $field['validation'],
            'position' => $position,
            'visibility' => $field['visibility'],
            'sensitivity' => $field['sensitivity'],
            'export_visible' => $field['export_visible'],
            'departments' => $field['departments'],
            'entity_mapping' => $field['entity_mapping'],
            'settings' => $field['settings'],
            'is_archived' => $field['archived'],
        ]);

        foreach ($field['options'] as $oPosition => $option) {
            FormFieldOption::create([
                'form_field_id' => $model->id,
                'value' => $option['value'],
                'label' => $option['label'],
                'position' => $oPosition,
            ]);
        }
        $this->persistConditions($version, 'field', $keyPrefix.$field['key'], $field['conditions']);

        return $model;
    }

    /**
     * @param  array<string, mixed>|null  $conditions
     */
    private function persistConditions(FormTemplateVersion $version, string $targetType, string $targetKey, ?array $conditions, int $group = 0): void
    {
        if ($conditions === null) {
            return;
        }
        foreach ($conditions['rules'] as $index => $rule) {
            if (isset($rule['rules'])) {
                $this->persistConditions($version, $targetType, $targetKey, $rule, $group + $index + 1);

                continue;
            }
            FormConditionalRule::create([
                'form_template_version_id' => $version->id,
                'target_type' => $targetType,
                'target_key' => $targetKey,
                'logic' => $conditions['logic'],
                'group_index' => $group,
                'source_field_key' => $rule['field'],
                'operator' => $rule['operator'],
                'value' => $rule['value'],
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $schema
     */
    public function createTemplate(string $name, string $kind, array $schema, ?User $user = null, ?string $description = null, bool $publish = false): FormTemplate
    {
        return DB::transaction(function () use ($name, $kind, $schema, $user, $description, $publish) {
            $template = FormTemplate::create([
                'name' => $name,
                'slug' => $this->uniqueSlug($name),
                'kind' => $kind,
                'description' => $description,
                'created_by' => $user?->id,
            ]);

            $version = $template->versions()->create(['version_number' => 1, 'status' => 'draft', 'created_by' => $user?->id]);
            $this->saveDraft($version, $schema);

            if ($publish) {
                $this->publish($version, $user);
            }

            if ($user) {
                $this->audit->user($user, 'form_template.created', $template, ['name' => $name, 'kind' => $kind]);
            }

            return $template->refresh();
        });
    }

    /**
     * Return the editable draft of a template, creating one from the published version if needed.
     */
    public function draftFor(FormTemplate $template, ?User $user = null): FormTemplateVersion
    {
        $draft = $template->draftVersion();
        if ($draft) {
            return $draft;
        }

        $base = $template->publishedVersion;

        return DB::transaction(function () use ($template, $base, $user) {
            $number = (int) $template->versions()->whereNull('client_id')->max('version_number') + 1;
            $draft = $template->versions()->create([
                'version_number' => $number,
                'status' => 'draft',
                'based_on_version_id' => $base?->id,
                'created_by' => $user?->id,
            ]);
            $this->saveDraft($draft, $base?->schema ?? ['sections' => [['key' => 'section_1', 'title' => 'Section 1', 'fields' => []]]]);

            return $draft;
        });
    }

    public function publish(FormTemplateVersion $version, ?User $user = null, ?string $notes = null): FormTemplateVersion
    {
        if (! $version->isEditable()) {
            throw ValidationException::withMessages(['version' => 'This version has already been published.']);
        }

        // Re-validate the stored schema before publishing.
        $this->normalize($version->schema ?? [], $version->template->kind);

        DB::transaction(function () use ($version, $user, $notes) {
            $version->forceFill([
                'status' => 'published',
                'published_at' => now(),
                'published_by' => $user?->id,
                'notes' => $notes ?? $version->notes,
            ])->save();

            if ($version->client_id === null) {
                $template = $version->template;
                $template->versions()->whereNull('client_id')->where('status', 'published')
                    ->where('id', '!=', $version->id)->update(['status' => 'superseded']);
                $template->forceFill(['published_version_id' => $version->id])->save();
            }
        });

        if ($user) {
            $this->audit->user($user, 'form_template.published', $version, [
                'template' => $version->template->name, 'version' => $version->version_number,
            ]);
        }

        return $version->refresh();
    }

    public function duplicate(FormTemplate $template, string $name, ?User $user = null): FormTemplate
    {
        $source = $template->draftVersion() ?? $template->publishedVersion;

        return $this->createTemplate($name, $template->kind, $source?->schema ?? ['sections' => []], $user, $template->description);
    }

    /**
     * Create (or fetch) a client-specific override draft based on the template's published version.
     */
    public function clientOverrideDraft(FormTemplate $template, Client $client, ?User $user = null): FormTemplateVersion
    {
        $existing = $template->versions()->where('client_id', $client->id)->where('status', 'draft')->first();
        if ($existing) {
            return $existing;
        }

        $instance = $client->formInstances()->where('form_template_id', $template->id)->first();
        $base = $instance?->templateVersion ?? $template->publishedVersion;
        $number = (int) $template->versions()->where('client_id', $client->id)->max('version_number') + 1;

        $draft = $template->versions()->create([
            'version_number' => $number,
            'status' => 'draft',
            'client_id' => $client->id,
            'based_on_version_id' => $base?->id,
            'created_by' => $user?->id,
        ]);

        return $this->saveDraft($draft, $base?->schema ?? ['sections' => []]);
    }

    /**
     * Preview how an instance's current answers map onto another version.
     * Answers are matched by stable field uid first, then by key.
     *
     * @return array{target_version_id: string, preserved: array<int, array<string, mixed>>, dropped: array<int, array<string, mixed>>, new_required: array<int, array<string, mixed>>, mapped_answers: array<string, mixed>}
     */
    public function migrationPreview(ClientFormInstance $instance, FormTemplateVersion $target): array
    {
        $current = new FormSchema($instance->templateVersion->schema ?? []);
        $next = new FormSchema($target->schema ?? []);
        $answers = $instance->submission?->data ?? [];

        $nextByUid = [];
        foreach ($next->fields() as $field) {
            $nextByUid[$field['uid']] = $field;
        }

        $preserved = [];
        $dropped = [];
        $mapped = [];
        foreach ($current->fields() as $key => $field) {
            if (! array_key_exists($key, $answers)) {
                continue;
            }
            $target_field = $nextByUid[$field['uid']] ?? $next->field($key);
            if ($target_field && $this->compatible($field['type'], $target_field['type'])) {
                $mapped[$target_field['key']] = $answers[$key];
                $preserved[] = ['from' => $key, 'to' => $target_field['key'], 'label' => $target_field['label']];
            } else {
                $dropped[] = ['key' => $key, 'label' => $field['label'], 'reason' => $target_field ? 'Incompatible field type' : 'Field removed in target version'];
            }
        }

        $newRequired = [];
        foreach ($next->fields() as $key => $field) {
            if (! empty($field['required']) && ! array_key_exists($key, $mapped) && FieldTypes::holdsValue($field['type'])) {
                $newRequired[] = ['key' => $key, 'label' => $field['label'], 'section' => $field['section_key']];
            }
        }

        return [
            'target_version_id' => $target->id,
            'preserved' => $preserved,
            'dropped' => $dropped,
            'new_required' => $newRequired,
            'mapped_answers' => $mapped,
        ];
    }

    /**
     * Move a client form instance to another published version, keeping compatible answers.
     * Dropped answers stay available in the previous immutable revisions.
     */
    public function migrateInstance(ClientFormInstance $instance, FormTemplateVersion $target, User $user): ClientFormInstance
    {
        if (! $target->isPublished() || $target->form_template_id !== $instance->form_template_id) {
            throw ValidationException::withMessages(['version' => 'Instances can only be migrated to a published version of the same template.']);
        }
        if ($target->client_id !== null && $target->client_id !== $instance->client_id) {
            throw ValidationException::withMessages(['version' => 'This override belongs to another client.']);
        }

        $preview = $this->migrationPreview($instance, $target);

        DB::transaction(function () use ($instance, $target, $preview) {
            $submission = $instance->submission;
            if ($submission) {
                $submission->forceFill([
                    'data' => $preview['mapped_answers'],
                    'lock_version' => $submission->lock_version + 1,
                ])->save();
                FormAnswer::where('form_submission_id', $submission->id)->delete();
            }
            $instance->forceFill(['form_template_version_id' => $target->id])->save();
        });

        $this->audit->user($user, 'form_instance.migrated', $instance, [
            'to_version' => $target->version_number,
            'preserved' => count($preview['preserved']),
            'dropped' => count($preview['dropped']),
        ], $instance->client_id);

        return $instance->refresh();
    }

    private function compatible(string $from, string $to): bool
    {
        if ($from === $to) {
            return true;
        }
        $families = [FieldTypes::TEXT, ['select', 'radio'], ['multi_select', 'checkboxes', 'tags'], ['toggle', 'consent'], ['number', 'currency']];
        foreach ($families as $family) {
            if (in_array($from, $family, true) && in_array($to, $family, true)) {
                return ! in_array('currency', [$from, $to], true) || $from === $to;
            }
        }

        return false;
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'template';
        $slug = $base;
        $i = 2;
        while (FormTemplate::where('slug', $slug)->exists()) {
            $slug = "{$base}-{$i}";
            $i++;
        }

        return $slug;
    }
}
