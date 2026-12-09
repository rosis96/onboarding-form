<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class ReplyScenarioTemplate extends Model
{
    use HasUlids;

    protected $table = 'reply_scenario_templates';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_essential' => 'boolean',
            'enforces_suppression' => 'boolean',
            'is_active' => 'boolean',
        ];
    }
}
