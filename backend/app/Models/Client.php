<?php

namespace App\Models;

use Database\Factories\ClientFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Client extends Model
{
    /** @use HasFactory<ClientFactory> */
    use HasFactory, HasUlids, SoftDeletes;

    public const STATUSES = [
        'not_started', 'onboarding_in_progress', 'onboarding_submitted', 'infrastructure_in_progress',
        'infrastructure_submitted', 'awaiting_review', 'changes_requested', 'approved', 'ready_for_launch',
        'active', 'paused', 'archived',
    ];

    protected $guarded = ['id', 'reference', 'created_by'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'company_details' => 'array',
            'overridden_fields' => 'array',
            'is_demo' => 'boolean',
            'last_activity_at' => 'datetime',
            'archived_at' => 'datetime',
            'target_launch_date' => 'date',
        ];
    }

    /**
     * Restrict a query to clients visible to the given user.
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->hasPermission('clients.view_all')) {
            return $query;
        }

        if (! $user->hasPermission('clients.view')) {
            return $query->whereRaw('1 = 0');
        }

        return $query->where(function (Builder $inner) use ($user) {
            $inner->where('account_manager_id', $user->id)
                ->orWhereHas('assignments', fn (Builder $assignment) => $assignment->where('user_id', $user->id));
        });
    }

    public function touchActivity(): void
    {
        $this->forceFill(['last_activity_at' => now()])->saveQuietly();
    }

    public function accountManager(): BelongsTo
    {
        return $this->belongsTo(User::class, 'account_manager_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function logo(): BelongsTo
    {
        return $this->belongsTo(UploadedFile::class, 'logo_file_id');
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(ClientAssignment::class);
    }

    public function formInstances(): HasMany
    {
        return $this->hasMany(ClientFormInstance::class);
    }

    public function onboardingForm(): HasOne
    {
        return $this->hasOne(ClientFormInstance::class)->where('kind', 'onboarding');
    }

    public function infrastructureForm(): HasOne
    {
        return $this->hasOne(ClientFormInstance::class)->where('kind', 'infrastructure');
    }

    public function accessLinks(): HasMany
    {
        return $this->hasMany(ClientAccessLink::class);
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(ClientContact::class);
    }

    public function senderProfiles(): HasMany
    {
        return $this->hasMany(SenderProfile::class);
    }

    public function domains(): HasMany
    {
        return $this->hasMany(ClientDomain::class);
    }

    public function emailInfrastructure(): HasOne
    {
        return $this->hasOne(EmailInfrastructure::class);
    }

    public function services(): HasMany
    {
        return $this->hasMany(Service::class);
    }

    public function icpProfiles(): HasMany
    {
        return $this->hasMany(IcpProfile::class);
    }

    public function blocklistEntries(): HasMany
    {
        return $this->hasMany(BlocklistEntry::class);
    }

    public function caseStudies(): HasMany
    {
        return $this->hasMany(CaseStudy::class);
    }

    public function valuePropositions(): HasMany
    {
        return $this->hasMany(ValueProposition::class);
    }

    public function messagingProfiles(): HasMany
    {
        return $this->hasMany(MessagingProfile::class);
    }

    public function replyScenarios(): HasMany
    {
        return $this->hasMany(ClientReplyScenario::class);
    }

    public function faqs(): HasMany
    {
        return $this->hasMany(ClientFaq::class);
    }

    public function calendarConnections(): HasMany
    {
        return $this->hasMany(CalendarConnection::class);
    }

    public function qualificationRules(): HasMany
    {
        return $this->hasMany(MeetingQualificationRule::class);
    }

    public function readinessItems(): HasMany
    {
        return $this->hasMany(ClientReadinessItem::class)->orderBy('position');
    }

    public function internalNotes(): HasMany
    {
        return $this->hasMany(InternalNote::class);
    }

    public function clarificationRequests(): HasMany
    {
        return $this->hasMany(ClarificationRequest::class);
    }

    public function files(): HasMany
    {
        return $this->hasMany(UploadedFile::class);
    }

    public function statusHistory(): HasMany
    {
        return $this->hasMany(ClientStatusHistory::class);
    }

    public function settings(): HasMany
    {
        return $this->hasMany(ClientSetting::class);
    }

    public function setting(string $key, mixed $default = null): mixed
    {
        $setting = $this->settings()->where('key', $key)->first();

        return $setting ? $setting->value : $default;
    }

    public function putSetting(string $key, mixed $value): void
    {
        $this->settings()->updateOrCreate(['key' => $key], ['value' => $value]);
    }
}
