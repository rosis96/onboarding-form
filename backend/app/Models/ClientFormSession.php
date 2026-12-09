<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClientFormSession extends Model
{
    use BelongsToClient, HasUlids;

    protected $guarded = ['id'];

    protected $hidden = ['session_hash', 'otp_code_hash'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'otp_expires_at' => 'datetime',
            'otp_verified_at' => 'datetime',
            'expires_at' => 'datetime',
            'last_seen_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public function formInstance(): BelongsTo
    {
        return $this->belongsTo(ClientFormInstance::class, 'client_form_instance_id');
    }

    public function accessLink(): BelongsTo
    {
        return $this->belongsTo(ClientAccessLink::class, 'client_access_link_id');
    }

    public function needsOtp(): bool
    {
        return $this->otp_code_hash !== null && $this->otp_verified_at === null;
    }
}
