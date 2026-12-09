<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class CalendarConnection extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes;

    protected $guarded = ['id', 'client_id', 'credentials'];

    /** Credentials are encrypted at rest and never serialized. */
    protected $hidden = ['credentials', 'oauth_state_hash'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'credentials' => 'encrypted:array',
            'scopes' => 'array',
            'service_ids' => 'array',
            'icp_profile_ids' => 'array',
            'is_test' => 'boolean',
            'is_verified' => 'boolean',
            'is_enabled' => 'boolean',
            'token_expires_at' => 'datetime',
            'last_synced_at' => 'datetime',
            'last_tested_at' => 'datetime',
        ];
    }

    public function eventTypes(): HasMany
    {
        return $this->hasMany(CalendarEventType::class);
    }

    public function meetingHost(): BelongsTo
    {
        return $this->belongsTo(MeetingHost::class);
    }

    public function backupHost(): BelongsTo
    {
        return $this->belongsTo(MeetingHost::class, 'backup_host_id');
    }

    public function hasCredentials(): bool
    {
        return ! empty($this->credentials);
    }
}
