<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class CalendarRoutingRule extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes;

    protected $table = 'calendar_routing_rules';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'conditions' => 'array',
            'is_fallback_rule' => 'boolean',
            'is_enabled' => 'boolean',
        ];
    }

    public function targetConnection(): BelongsTo
    {
        return $this->belongsTo(CalendarConnection::class, 'target_connection_id');
    }

    public function fallbackConnection(): BelongsTo
    {
        return $this->belongsTo(CalendarConnection::class, 'fallback_connection_id');
    }

    public function targetHost(): BelongsTo
    {
        return $this->belongsTo(MeetingHost::class, 'target_host_id');
    }
}
