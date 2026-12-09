<?php

namespace App\Models\Concerns;

use App\Models\Client;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Marks a model as owned by a client. Every client-owned record must be scoped through its client.
 */
trait BelongsToClient
{
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    public function scopeForClient(Builder $query, Client|string $client): Builder
    {
        return $query->where($this->getTable().'.client_id', $client instanceof Client ? $client->getKey() : $client);
    }
}
