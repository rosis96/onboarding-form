<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use App\Models\Concerns\TracksFormSource;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class SenderProfile extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes, TracksFormSource;

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'services_represented' => 'array',
            'attends_meetings' => 'boolean',
            'name_usage_allowed' => 'boolean',
            'photo_usage_allowed' => 'boolean',
            'overridden_fields' => 'array',
            'approved_at' => 'datetime',
        ];
    }

    public function photo(): BelongsTo
    {
        return $this->belongsTo(UploadedFile::class, 'photo_file_id');
    }

    public function authorizations(): HasMany
    {
        return $this->hasMany(SenderAuthorization::class)->latest('confirmed_at');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function hasActiveAuthorization(): bool
    {
        return $this->authorizations()->whereNull('revoked_at')->exists();
    }

    public function fullName(): string
    {
        return trim($this->first_name.' '.$this->last_name);
    }
}
