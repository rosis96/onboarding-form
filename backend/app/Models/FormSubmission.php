<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FormSubmission extends Model
{
    use BelongsToClient, HasUlids;

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['data' => 'array', 'last_saved_at' => 'datetime', 'lock_version' => 'integer'];
    }

    public function instance(): BelongsTo
    {
        return $this->belongsTo(ClientFormInstance::class, 'client_form_instance_id');
    }

    public function revisions(): HasMany
    {
        return $this->hasMany(SubmissionRevision::class)->orderByDesc('revision_number');
    }

    public function latestRevision(): ?SubmissionRevision
    {
        return $this->revisions()->first();
    }
}
