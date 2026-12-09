<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Model;

class IcpIndustry extends Model
{
    use BelongsToClient;

    protected $table = 'icp_industries';

    protected $guarded = ['id'];

    public $timestamps = false;
}
