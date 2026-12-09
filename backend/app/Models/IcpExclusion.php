<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Model;

class IcpExclusion extends Model
{
    use BelongsToClient;

    protected $table = 'icp_exclusions';

    protected $guarded = ['id'];

    public $timestamps = false;
}
