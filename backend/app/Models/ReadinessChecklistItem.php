<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class ReadinessChecklistItem extends Model
{
    use HasUlids;

    protected $table = 'readiness_checklist_items';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_blocking' => 'boolean',
        ];
    }
}
