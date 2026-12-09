<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FormTemplate extends Model
{
    use HasUlids;

    public const KINDS = ['onboarding', 'infrastructure'];

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['is_default' => 'boolean', 'archived_at' => 'datetime'];
    }

    public function versions(): HasMany
    {
        return $this->hasMany(FormTemplateVersion::class);
    }

    public function publishedVersion(): BelongsTo
    {
        return $this->belongsTo(FormTemplateVersion::class, 'published_version_id');
    }

    public function draftVersion(): ?FormTemplateVersion
    {
        return $this->versions()->whereNull('client_id')->where('status', 'draft')->latest('version_number')->first();
    }
}
