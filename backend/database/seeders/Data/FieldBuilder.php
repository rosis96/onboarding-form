<?php

namespace Database\Seeders\Data;

/**
 * Small helpers that keep the default form template definitions readable.
 */
final class FieldBuilder
{
    /**
     * @param  array<string, mixed>  $extra
     * @return array<string, mixed>
     */
    public static function field(string $key, string $type, string $label, array $extra = []): array
    {
        return array_merge([
            'key' => $key,
            'type' => $type,
            'label' => $label,
            'required' => false,
            'visibility' => 'standard',
            'sensitivity' => 'normal',
            'export_visible' => true,
        ], $extra);
    }

    /**
     * @param  array<string, string>  $options  value => label
     * @return array<int, array{value: string, label: string}>
     */
    public static function options(array $options): array
    {
        $list = [];
        foreach ($options as $value => $label) {
            $list[] = ['value' => (string) $value, 'label' => $label];
        }

        return $list;
    }

    /**
     * Condition helper: single rule.
     *
     * @return array{logic: string, rules: array<int, array<string, mixed>>}
     */
    public static function when(string $field, string $operator, mixed $value = null): array
    {
        return ['logic' => 'and', 'rules' => [['field' => $field, 'operator' => $operator, 'value' => $value]]];
    }

    /**
     * @param  array<int, string>  $accept
     * @return array<string, mixed>
     */
    public static function files(array $accept, int $maxSizeMb = 20, int $maxFiles = 10): array
    {
        return ['accept' => $accept, 'max_size_mb' => $maxSizeMb, 'max_files' => $maxFiles];
    }

    /**
     * Entity attribute mapping for a child or singleton field.
     *
     * @return array<string, string>
     */
    public static function map(string $attribute, ?string $entity = null): array
    {
        return array_filter(['entity' => $entity, 'attribute' => $attribute]);
    }

    public const DOCUMENTS = ['pdf', 'docx', 'pptx', 'xlsx', 'csv', 'txt', 'jpg', 'jpeg', 'png', 'webp'];

    public const IMAGES = ['jpg', 'jpeg', 'png', 'webp'];

    public const YES_NO_PERMISSION = ['yes' => 'Yes', 'no' => 'No', 'with_approval' => 'Only with approval'];
}
