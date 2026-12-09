<?php

namespace App\Services\Forms;

/**
 * Evaluates conditional visibility rules. The TypeScript implementation in
 * frontend/lib/forms/conditions.ts mirrors this logic exactly.
 *
 * Condition shape: { logic: "and"|"or", rules: [{ field: string, operator: string, value: mixed }] }
 * A rule may itself be a nested condition group ({ logic, rules }).
 */
class ConditionEvaluator
{
    /**
     * @param  array<string, mixed>|null  $condition
     * @param  array<string, mixed>  $answers
     */
    public function passes(?array $condition, array $answers): bool
    {
        if ($condition === null || empty($condition['rules'])) {
            return true;
        }

        $logic = ($condition['logic'] ?? 'and') === 'or' ? 'or' : 'and';

        foreach ($condition['rules'] as $rule) {
            $result = isset($rule['rules'])
                ? $this->passes($rule, $answers)
                : $this->evaluateRule($rule, $answers);

            if ($logic === 'or' && $result) {
                return true;
            }

            if ($logic === 'and' && ! $result) {
                return false;
            }
        }

        return $logic === 'and';
    }

    /**
     * @param  array<string, mixed>  $rule
     * @param  array<string, mixed>  $answers
     */
    public function evaluateRule(array $rule, array $answers): bool
    {
        $actual = $answers[$rule['field'] ?? ''] ?? null;
        $expected = $rule['value'] ?? null;

        return match ($rule['operator'] ?? 'equals') {
            'equals' => $this->normalizeScalar($actual) === $this->normalizeScalar($expected),
            'not_equals' => $this->normalizeScalar($actual) !== $this->normalizeScalar($expected),
            'contains' => $this->contains($actual, $expected),
            'not_contains' => ! $this->contains($actual, $expected),
            'greater_than' => is_numeric($actual) && is_numeric($expected) && (float) $actual > (float) $expected,
            'less_than' => is_numeric($actual) && is_numeric($expected) && (float) $actual < (float) $expected,
            'is_empty' => self::isEmpty($actual),
            'is_not_empty' => ! self::isEmpty($actual),
            'includes_option' => is_array($actual)
                ? in_array($this->normalizeScalar($expected), array_map(fn ($v) => $this->normalizeScalar($v), $actual), true)
                : $this->normalizeScalar($actual) === $this->normalizeScalar($expected),
            default => false,
        };
    }

    public static function isEmpty(mixed $value): bool
    {
        if ($value === null || $value === false) {
            return true;
        }

        if (is_string($value)) {
            return trim($value) === '';
        }

        if (is_array($value)) {
            if ($value === []) {
                return true;
            }

            // Structured values such as {amount: null} or {min: null, max: null}.
            if (! array_is_list($value)) {
                foreach ($value as $key => $inner) {
                    if ($key !== '_id' && ! self::isEmpty($inner)) {
                        return false;
                    }
                }

                return true;
            }
        }

        return false;
    }

    private function normalizeScalar(mixed $value): string
    {
        if (is_bool($value)) {
            return $value ? 'true' : 'false';
        }

        if (is_array($value)) {
            return json_encode($value) ?: '';
        }

        return mb_strtolower(trim((string) $value));
    }

    private function contains(mixed $actual, mixed $expected): bool
    {
        if (is_array($actual)) {
            return in_array($this->normalizeScalar($expected), array_map(fn ($v) => $this->normalizeScalar($v), $actual), true);
        }

        $needle = $this->normalizeScalar($expected);

        return $needle !== '' && str_contains($this->normalizeScalar($actual), $needle);
    }
}
