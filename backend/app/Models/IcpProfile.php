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

class IcpProfile extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes, TracksFormSource;

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'funding_stages' => 'array',
            'ownership_types' => 'array',
            'technologies' => 'array',
            'certifications' => 'array',
            'seniority_levels' => 'array',
            'departments' => 'array',
            'pain_points' => 'array',
            'qualification' => 'array',
            'intelligence' => 'array',
            'revenue_min' => 'decimal:2',
            'revenue_max' => 'decimal:2',
            'minimum_budget' => 'decimal:2',
            'overridden_fields' => 'array',
            'approved_at' => 'datetime',
        ];
    }

    public function industries(): HasMany
    {
        return $this->hasMany(IcpIndustry::class);
    }

    public function locations(): HasMany
    {
        return $this->hasMany(IcpLocation::class);
    }

    public function jobTitles(): HasMany
    {
        return $this->hasMany(IcpJobTitle::class);
    }

    public function buyingSignals(): HasMany
    {
        return $this->hasMany(IcpBuyingSignal::class);
    }

    public function exclusions(): HasMany
    {
        return $this->hasMany(IcpExclusion::class);
    }

    public function exampleCompanies(): HasMany
    {
        return $this->hasMany(IcpExampleCompany::class);
    }

    public function services(): BelongsToMany
    {
        return $this->belongsToMany(Service::class, 'service_icp_relationships');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
