<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class ClientFormInstance extends Model
{
    use BelongsToClient, HasUlids;

    public const STATUSES = ['not_started', 'in_progress', 'submitted', 'changes_requested', 'approved'];

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'editable_scope' => 'array',
            'is_enabled' => 'boolean',
            'started_at' => 'datetime',
            'submitted_at' => 'datetime',
            'approved_at' => 'datetime',
            'due_at' => 'datetime',
            'last_reminder_at' => 'datetime',
        ];
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(FormTemplate::class, 'form_template_id');
    }

    public function templateVersion(): BelongsTo
    {
        return $this->belongsTo(FormTemplateVersion::class, 'form_template_version_id');
    }

    public function submission(): HasOne
    {
        return $this->hasOne(FormSubmission::class);
    }

    public function accessLinks(): HasMany
    {
        return $this->hasMany(ClientAccessLink::class);
    }

    public function clarificationRequests(): HasMany
    {
        return $this->hasMany(ClarificationRequest::class);
    }

    public function sectionReviews(): HasMany
    {
        return $this->hasMany(SectionReview::class);
    }

    /**
     * Whether the client may currently change answers, and which keys are open.
     *
     * @return array{mode: string, fields: array<int, string>, sections: array<int, string>}
     */
    public function editability(): array
    {
        if (in_array($this->status, ['not_started', 'in_progress'], true)) {
            return ['mode' => 'all', 'fields' => [], 'sections' => []];
        }

        $scope = $this->editable_scope ?? [];

        return [
            'mode' => $scope['mode'] ?? 'none',
            'fields' => $scope['fields'] ?? [],
            'sections' => $scope['sections'] ?? [],
        ];
    }
}
