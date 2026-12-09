<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class IntegrationSetting extends Model
{
    protected $table = 'integration_settings';

    protected $guarded = ['id'];

    protected $hidden = ['secrets'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'config' => 'array',
            'secrets' => 'encrypted:array',
            'is_enabled' => 'boolean',
            'verified_at' => 'datetime',
        ];
    }
}
