<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use App\Models\Concerns\TracksFormSource;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class EmailInfrastructure extends Model
{
    use BelongsToClient, HasUlids, TracksFormSource;

    protected $table = 'email_infrastructure';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'overridden_fields' => 'array',
            'previously_ran_cold_outreach' => 'boolean',
            'campaigns_currently_running' => 'boolean',
            'has_existing_lead_lists' => 'boolean',
            'has_existing_suppression_lists' => 'boolean',
        ];
    }
}
