<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SenderAuthorization extends Model
{
    use BelongsToClient, HasUlids;

    protected $table = 'sender_authorizations';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'confirmed_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public function senderProfile(): BelongsTo
    {
        return $this->belongsTo(SenderProfile::class);
    }
}
