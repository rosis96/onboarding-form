<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use App\Models\Concerns\TracksFormSource;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class ReplyHandlingSetting extends Model
{
    use BelongsToClient, HasUlids, TracksFormSource;

    protected $table = 'reply_handling_settings';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'settings' => 'array',
            'overridden_fields' => 'array',
        ];
    }
}
