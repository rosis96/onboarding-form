<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use App\Models\Concerns\TracksFormSource;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class CaseStudy extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes, TracksFormSource;

    public const VISIBILITIES = ['public_approved', 'private_approved', 'anonymous_only', 'internal_only', 'pending_approval'];

    /** Visibilities that may appear in materials used with prospects. */
    public const EXTERNAL_VISIBILITIES = ['public_approved', 'private_approved', 'anonymous_only'];

    protected $table = 'case_studies';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['overridden_fields' => 'array', 'approved_at' => 'datetime'];
    }

    /**
     * Case studies that are both approved internally and cleared for external use.
     */
    public function scopeExternallyUsable(Builder $query): Builder
    {
        return $query->where('approval_status', 'approved')->whereIn('visibility', self::EXTERNAL_VISIBILITIES);
    }

    public function results(): HasMany
    {
        return $this->hasMany(CaseStudyResult::class);
    }

    public function permissions(): HasOne
    {
        return $this->hasOne(CaseStudyPermission::class);
    }

    public function services(): BelongsToMany
    {
        return $this->belongsToMany(Service::class, 'case_study_service_relationships');
    }

    public function icpProfiles(): BelongsToMany
    {
        return $this->belongsToMany(IcpProfile::class, 'case_study_icp_relationships');
    }

    public function customerLogo(): BelongsTo
    {
        return $this->belongsTo(UploadedFile::class, 'customer_logo_file_id');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
