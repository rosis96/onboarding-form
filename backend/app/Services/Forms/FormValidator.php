<?php

namespace App\Services\Forms;

use Illuminate\Support\Facades\Validator;

/**
 * Server-side validation of dynamic form answers.
 *
 * - Draft mode (autosave): validates formats and limits of provided values only.
 * - Submit mode: additionally enforces required fields that are currently visible.
 */
class FormValidator
{
    public function __construct(private readonly ConditionEvaluator $conditions = new ConditionEvaluator) {}

    /**
     * @param  array<string, mixed>  $answers  Full answer set after applying the patch.
     * @param  array<int, string>|null  $onlyKeys  Restrict validation to these top-level keys.
     * @return array<string, array<int, string>> Field path => messages.
     */
    public function validate(FormSchema $schema, array $answers, bool $submit, ?array $onlyKeys = null): array
    {
        $errors = [];

        foreach ($schema->visibleFieldsBySection($answers) as $fields) {
            foreach ($fields as $key => $field) {
                if ($onlyKeys !== null && ! in_array($key, $onlyKeys, true)) {
                    continue;
                }
                $value = $answers[$key] ?? null;
                foreach ($this->validateValue($field, $value, $submit, $answers) as $path => $messages) {
                    $errors[$path === '' ? $key : "{$key}.{$path}"] = $messages;
                }
            }
        }

        return $errors;
    }

    /**
     * @param  array<string, mixed>  $field
     * @param  array<string, mixed>  $context
     * @return array<string, array<int, string>>
     */
    private function validateValue(array $field, mixed $value, bool $submit, array $context): array
    {
        $label = $field['label'] ?? $field['key'];
        $empty = ConditionEvaluator::isEmpty($value);

        if ($empty) {
            if ($submit && ! empty($field['required'])) {
                return ['' => [$field['type'] === 'consent' ? "Please confirm: {$label}" : "{$label} is required."]];
            }

            return [];
        }

        $type = $field['type'];
        if ($type === 'repeatable_group') {
            return $this->validateGroup($field, $value, $submit, $context);
        }

        if (in_array($type, ['qa_group', 'scenario_set'], true)) {
            return $this->validateList($field, $value);
        }

        $rules = $this->rulesFor($field);
        if ($rules === []) {
            return [];
        }

        $validator = Validator::make(['v' => $value], ['v' => $rules], [], ['v' => $label]);
        if ($validator->fails()) {
            $flattened = [];
            foreach ($validator->errors()->toArray() as $attribute => $messages) {
                $path = $attribute === 'v' ? '' : substr($attribute, 2);
                $flattened[$path] = $messages;
            }

            return $flattened;
        }

        if ($type === 'numeric_range' && isset($value['min'], $value['max']) && is_numeric($value['min']) && is_numeric($value['max']) && $value['min'] > $value['max']) {
            return ['' => ["{$label}: the minimum cannot exceed the maximum."]];
        }

        return [];
    }

    /**
     * @param  array<string, mixed>  $field
     * @return array<int, mixed>
     */
    public function rulesFor(array $field): array
    {
        $v = $field['validation'] ?? [];
        $options = array_map(fn ($o) => (string) $o['value'], $field['options'] ?? []);
        $allowOther = ! empty($field['settings']['allow_other']);

        $rules = match ($field['type']) {
            'short_text' => ['string', 'max:'.($v['max_length'] ?? 500)],
            'long_text', 'paste' => ['string', 'max:'.($v['max_length'] ?? 20000)],
            'rich_text' => ['string', 'max:'.($v['max_length'] ?? 50000)],
            'email' => ['string', 'email:rfc', 'max:254'],
            'phone' => ['string', 'max:50', 'regex:/^[0-9+().\-\s\/x]{5,50}$/i'],
            'url' => ['string', 'max:2048', 'url:http,https'],
            'number' => ['numeric'],
            'currency' => ['array:amount,currency', 'required_array_keys:amount'],
            'numeric_range' => ['array:min,max'],
            'date' => ['date_format:Y-m-d'],
            'time' => ['date_format:H:i'],
            'country' => ! empty($field['settings']['multiple']) ? ['array', 'max:300'] : ['string', 'size:2'],
            'timezone' => ['string', 'timezone:all'],
            'select', 'radio' => $allowOther ? ['string', 'max:500'] : ['string', 'in:'.implode(',', $options)],
            'yes_no' => ['string', 'in:yes,no,unsure'],
            'multi_select', 'checkboxes' => ['array', 'max:'.($v['max_items'] ?? 200)],
            'tags' => ['array', 'max:'.($v['max_items'] ?? 200)],
            'toggle', 'consent' => ['boolean'],
            'file', 'image', 'csv_upload' => ['string', 'ulid'],
            'files' => ['array', 'max:'.($v['max_files'] ?? 20)],
            'reference' => ! empty($field['settings']['multiple']) ? ['array'] : ['string', 'max:26'],
            default => [],
        };

        if ($field['type'] === 'number') {
            if (isset($v['min'])) {
                $rules[] = 'min:'.$v['min'];
            }
            if (isset($v['max'])) {
                $rules[] = 'max:'.$v['max'];
            }
        }
        if (in_array($field['type'], ['short_text', 'long_text'], true) && isset($v['min_length'])) {
            $rules[] = 'min:'.$v['min_length'];
        }
        if ($field['type'] === 'consent' && ! empty($field['required'])) {
            $rules[] = 'accepted';
        }

        return $rules;
    }

    /**
     * Element-level rules for array based types are checked here because they need per-item paths.
     *
     * @param  array<string, mixed>  $field
     * @param  array<string, mixed>  $context
     * @return array<string, array<int, string>>
     */
    private function validateGroup(array $field, mixed $value, bool $submit, array $context): array
    {
        $label = $field['label'] ?? $field['key'];
        if (! is_array($value) || ! array_is_list($value)) {
            return ['' => ["{$label} must be a list."]];
        }

        $errors = [];
        $max = $field['validation']['max_items'] ?? 100;
        $min = $field['validation']['min_items'] ?? null;
        if (count($value) > $max) {
            $errors[''] = ["{$label} may contain at most {$max} entries."];
        }
        if ($submit && $min !== null && count($value) < $min) {
            $errors[''] = ["{$label} requires at least {$min} entries."];
        }

        $seen = [];
        foreach ($value as $index => $item) {
            if (! is_array($item) || empty($item['_id']) || ! is_string($item['_id']) || strlen($item['_id']) > 26) {
                $errors["{$index}"] = ['Each entry requires a valid identifier.'];

                continue;
            }
            if (isset($seen[$item['_id']])) {
                $errors["{$index}"] = ['Duplicate entry identifier.'];
            }
            $seen[$item['_id']] = true;

            $itemContext = array_merge($context, $item);
            foreach ($field['fields'] ?? [] as $child) {
                if (! FieldTypes::holdsValue($child['type']) || ! $this->conditions->passes($child['conditions'] ?? null, $itemContext)) {
                    continue;
                }
                foreach ($this->validateValue($child, $item[$child['key']] ?? null, $submit, $itemContext) as $path => $messages) {
                    $errors[$index.'.'.$child['key'].($path === '' ? '' : ".{$path}")] = $messages;
                }
            }
        }

        return $errors;
    }

    /**
     * Q&A groups and scenario sets: list of free-form objects with identifiers and text values.
     *
     * @param  array<string, mixed>  $field
     * @return array<string, array<int, string>>
     */
    private function validateList(array $field, mixed $value): array
    {
        if (! is_array($value) || ! array_is_list($value) || count($value) > 200) {
            return ['' => [($field['label'] ?? 'This field').' must be a list of at most 200 entries.']];
        }

        foreach ($value as $index => $item) {
            if (! is_array($item) || empty($item['_id'])) {
                return ["{$index}" => ['Each entry requires a valid identifier.']];
            }
            foreach ($item as $key => $inner) {
                if (is_string($inner) && mb_strlen($inner) > 20000) {
                    return ["{$index}.{$key}" => ['This answer is too long.']];
                }
                if (! is_string($key) || strlen($key) > 100) {
                    return ["{$index}" => ['Invalid entry.']];
                }
            }
        }

        return [];
    }
}
