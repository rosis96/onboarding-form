<?php

namespace App\Models\Concerns;

/**
 * Structured records that may be projected from dynamic form answers.
 *
 * - source: "form" when created by the client form, "admin" when created internally.
 * - source_item_uid: the repeatable-group item identifier that produced the record.
 * - overridden_fields: attributes edited by an administrator; form re-syncs never overwrite them.
 */
trait TracksFormSource
{
    /**
     * @param  array<int, string>  $attributes
     */
    public function markOverridden(array $attributes): void
    {
        if ($this->source !== 'form') {
            return;
        }

        $current = $this->overridden_fields ?? [];
        $this->overridden_fields = array_values(array_unique([...$current, ...$attributes]));
    }

    public function isOverridden(string $attribute): bool
    {
        return in_array($attribute, $this->overridden_fields ?? [], true);
    }
}
