<?php

namespace App\Services\Forms;

/**
 * Catalogue of supported dynamic form field types.
 */
final class FieldTypes
{
    public const TEXT = ['short_text', 'long_text', 'rich_text', 'email', 'phone', 'url', 'paste'];

    public const NUMERIC = ['number', 'currency', 'numeric_range'];

    public const CHOICE_SINGLE = ['select', 'radio', 'yes_no'];

    public const CHOICE_MULTI = ['multi_select', 'checkboxes'];

    public const FILE = ['file', 'image', 'files', 'csv_upload'];

    public const GROUPS = ['repeatable_group', 'qa_group', 'scenario_set'];

    /** Field types that only display content and never hold a value. */
    public const DISPLAY = ['heading', 'info'];

    /** Field types backed by dedicated secure components rather than answer values. */
    public const COMPONENTS = ['integration', 'blocklist'];

    public const ALL = [
        'short_text', 'long_text', 'rich_text', 'email', 'phone', 'url', 'number', 'currency', 'numeric_range',
        'date', 'time', 'country', 'timezone', 'select', 'multi_select', 'radio', 'checkboxes', 'yes_no', 'toggle',
        'tags', 'file', 'files', 'image', 'csv_upload', 'paste', 'repeatable_group', 'qa_group', 'scenario_set',
        'heading', 'info', 'consent', 'integration', 'blocklist', 'reference',
    ];

    public const OPERATORS = [
        'equals', 'not_equals', 'contains', 'not_contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty',
        'includes_option',
    ];

    public static function holdsValue(string $type): bool
    {
        return ! in_array($type, [...self::DISPLAY, ...self::COMPONENTS], true);
    }

    public static function hasOptions(string $type): bool
    {
        return in_array($type, ['select', 'multi_select', 'radio', 'checkboxes'], true);
    }
}
