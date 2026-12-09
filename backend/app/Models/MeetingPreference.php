<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use App\Models\Concerns\TracksFormSource;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class MeetingPreference extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes, TracksFormSource;

    protected $table = 'meeting_preferences';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'available_days' => 'array',
            'details' => 'array',
            'allow_same_day' => 'boolean',
            'allow_weekends' => 'boolean',
            'overridden_fields' => 'array',
        ];
    }

    public function meetingHost(): BelongsTo
    {
        return $this->belongsTo(MeetingHost::class);
    }
}
