<?php

namespace App\Services\Forms;

/**
 * Read-only helper around a compiled form schema.
 *
 * Hidden-answer policy: answers to fields hidden by conditional logic are RETAINED in the
 * working draft (so toggling a condition back restores them) but are EXCLUDED from
 * validation, completion calculation, submitted revisions and structured-record syncing.
 */
class FormSchema
{
    /**
     * @param  array<string, mixed>  $schema
     */
    public function __construct(public readonly array $schema, private readonly ConditionEvaluator $conditions = new ConditionEvaluator) {}

    /**
     * @return array<int, array<string, mixed>>
     */
    public function sections(): array
    {
        return $this->schema['sections'] ?? [];
    }

    /**
     * Top-level fields across all sections, each annotated with its section key.
     *
     * @return array<string, array<string, mixed>>
     */
    public function fields(): array
    {
        $fields = [];
        foreach ($this->sections() as $section) {
            foreach ($section['fields'] ?? [] as $field) {
                if (! empty($field['archived'])) {
                    continue;
                }
                $field['section_key'] = $section['key'];
                $fields[$field['key']] = $field;
            }
        }

        return $fields;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function field(string $key): ?array
    {
        return $this->fields()[$key] ?? null;
    }

    /**
     * Resolve a field label, including "group.child" paths.
     */
    public function label(string $key): ?string
    {
        if (str_contains($key, '.')) {
            [$groupKey, $childKey] = explode('.', $key, 2);
            foreach ($this->field($groupKey)['fields'] ?? [] as $child) {
                if ($child['key'] === $childKey) {
                    return $child['label'];
                }
            }

            return null;
        }

        return $this->field($key)['label'] ?? null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function section(string $key): ?array
    {
        foreach ($this->sections() as $section) {
            if ($section['key'] === $key) {
                return $section;
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $answers
     */
    public function isSectionVisible(array $section, array $answers): bool
    {
        return $this->conditions->passes($section['conditions'] ?? null, $answers);
    }

    /**
     * @param  array<string, mixed>  $field
     * @param  array<string, mixed>  $answers
     */
    public function isFieldVisible(array $field, array $answers): bool
    {
        return empty($field['archived']) && $this->conditions->passes($field['conditions'] ?? null, $answers);
    }

    /**
     * Visible, value-holding top-level fields grouped by section key.
     *
     * @param  array<string, mixed>  $answers
     * @return array<string, array<string, array<string, mixed>>>
     */
    public function visibleFieldsBySection(array $answers): array
    {
        $result = [];
        foreach ($this->sections() as $section) {
            if (! $this->isSectionVisible($section, $answers)) {
                continue;
            }
            $result[$section['key']] = [];
            foreach ($section['fields'] ?? [] as $field) {
                if ($this->isFieldVisible($field, $answers) && FieldTypes::holdsValue($field['type'])) {
                    $result[$section['key']][$field['key']] = $field;
                }
            }
        }

        return $result;
    }

    /**
     * Strip hidden answers (top-level and inside repeatable items) for submission snapshots.
     *
     * @param  array<string, mixed>  $answers
     * @return array<string, mixed>
     */
    public function visibleAnswers(array $answers): array
    {
        $visible = [];
        foreach ($this->visibleFieldsBySection($answers) as $fields) {
            foreach ($fields as $key => $field) {
                if (! array_key_exists($key, $answers)) {
                    continue;
                }
                $value = $answers[$key];
                if (in_array($field['type'], FieldTypes::GROUPS, true) && is_array($value)) {
                    $value = array_values(array_map(
                        fn ($item) => is_array($item) ? $this->visibleItem($field, $item, $answers) : $item,
                        $value,
                    ));
                }
                $visible[$key] = $value;
            }
        }

        return $visible;
    }

    /**
     * @param  array<string, mixed>  $group
     * @param  array<string, mixed>  $item
     * @param  array<string, mixed>  $answers
     * @return array<string, mixed>
     */
    public function visibleItem(array $group, array $item, array $answers): array
    {
        if (($group['type'] ?? null) !== 'repeatable_group') {
            return $item;
        }

        $context = array_merge($answers, $item);
        $clean = ['_id' => $item['_id'] ?? null];
        foreach ($group['fields'] ?? [] as $child) {
            if ($this->isFieldVisible($child, $context) && array_key_exists($child['key'], $item)) {
                $clean[$child['key']] = $item[$child['key']];
            }
        }

        return $clean;
    }

    /**
     * Required visible fields used for completion percentage, keyed "section.field".
     *
     * @param  array<string, mixed>  $answers
     * @return array{required: int, answered: int, percent: int, missing: array<int, array{section: string, field: string, label: string}>}
     */
    public function completion(array $answers): array
    {
        $required = 0;
        $answered = 0;
        $missing = [];

        foreach ($this->visibleFieldsBySection($answers) as $sectionKey => $fields) {
            foreach ($fields as $key => $field) {
                if (empty($field['required'])) {
                    continue;
                }
                $required++;
                if (! ConditionEvaluator::isEmpty($answers[$key] ?? null) && $this->groupItemsComplete($field, $answers[$key], $answers)) {
                    $answered++;
                } else {
                    $missing[] = ['section' => $sectionKey, 'field' => $key, 'label' => $field['label']];
                }
            }
        }

        return [
            'required' => $required,
            'answered' => $answered,
            'percent' => $required === 0 ? 100 : (int) floor(($answered / $required) * 100),
            'missing' => $missing,
        ];
    }

    /**
     * @param  array<string, mixed>  $field
     * @param  array<string, mixed>  $answers
     */
    private function groupItemsComplete(array $field, mixed $value, array $answers): bool
    {
        if ($field['type'] !== 'repeatable_group' || ! is_array($value)) {
            return true;
        }

        foreach ($value as $item) {
            $context = array_merge($answers, is_array($item) ? $item : []);
            foreach ($field['fields'] ?? [] as $child) {
                if (! empty($child['required']) && FieldTypes::holdsValue($child['type'])
                    && $this->isFieldVisible($child, $context)
                    && ConditionEvaluator::isEmpty($item[$child['key']] ?? null)) {
                    return false;
                }
            }
        }

        return true;
    }

    /**
     * Fields (top-level) that map to a structured entity.
     *
     * @return array<string, array<string, mixed>>
     */
    public function mappedFields(): array
    {
        return array_filter($this->fields(), fn (array $field) => ! empty($field['entity_mapping']['entity']));
    }
}
