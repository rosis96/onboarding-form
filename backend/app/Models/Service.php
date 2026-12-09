<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use App\Models\Concerns\TracksFormSource;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Service extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes, TracksFormSource;

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'industries' => 'array',
            'starting_price' => 'decimal:2',
            'average_project_value' => 'decimal:2',
            'minimum_budget' => 'decimal:2',
            'overridden_fields' => 'array',
            'approved_at' => 'datetime',
        ];
    }

    public function outcomes(): HasMany
    {
        return $this->hasMany(ServiceOutcome::class);
    }

    public function offers(): HasMany
    {
        return $this->hasMany(ServiceOffer::class);
    }

    public function icpProfiles(): BelongsToMany
    {
        return $this->belongsToMany(IcpProfile::class, 'service_icp_relationships');
    }

    public function caseStudies(): BelongsToMany
    {
        return $this->belongsToMany(CaseStudy::class, 'case_study_service_relationships');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
