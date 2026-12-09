<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class GlobalSuppressionEntry extends Model
{
    use HasUlids;

    protected $table = 'global_suppression_entries';

    protected $guarded = ['id'];
}
