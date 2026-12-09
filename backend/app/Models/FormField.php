<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FormField extends Model
{
    use HasUlids;

    protected $table = 'form_fields';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'default_value' => 'array',
            'validation' => 'array',
            'departments' => 'array',
            'entity_mapping' => 'array',
            'settings' => 'array',
            'required' => 'boolean',
            'export_visible' => 'boolean',
            'is_archived' => 'boolean',
        ];
    }

    public function section(): BelongsTo
    {
        return $this->belongsTo(FormSection::class, 'form_section_id');
    }

    public function options(): HasMany
    {
        return $this->hasMany(FormFieldOption::class);
    }
}
