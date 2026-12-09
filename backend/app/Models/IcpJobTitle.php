<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Model;

class IcpJobTitle extends Model
{
    use BelongsToClient;

    protected $table = 'icp_job_titles';

    protected $guarded = ['id'];

    public $timestamps = false;
}
