<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ClientAccessLink extends Model
{
    use BelongsToClient, HasUlids;

    protected $guarded = ['id'];

    protected $hidden = ['token_hash', 'token_encrypted'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'token_encrypted' => 'encrypted',
            'require_otp' => 'boolean',
            'expires_at' => 'datetime',
            'last_accessed_at' => 'datetime',
            'last_sent_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public function formInstance(): BelongsTo
    {
        return $this->belongsTo(ClientFormInstance::class, 'client_form_instance_id');
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(ClientFormSession::class);
    }

    public function isUsable(): bool
    {
        return $this->status === 'active' && ($this->expires_at === null || $this->expires_at->isFuture());
    }

    public function effectiveStatus(): string
    {
        if ($this->status === 'active' && $this->expires_at !== null && $this->expires_at->isPast()) {
            return 'expired';
        }

        return $this->status;
    }
}
