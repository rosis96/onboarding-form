<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class IntegrationWebhookEvent extends Model
{
    protected $table = 'integration_webhook_events';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'payload' => 'array',
            'signature_valid' => 'boolean',
            'processed_at' => 'datetime',
        ];
    }
}
