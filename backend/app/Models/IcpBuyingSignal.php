<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Model;

class IcpBuyingSignal extends Model
{
    use BelongsToClient;

    protected $table = 'icp_buying_signals';

    protected $guarded = ['id'];

    public $timestamps = false;
}
