<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class UploadedFile extends Model
{
    use BelongsToClient, HasUlids, SoftDeletes;

    protected $table = 'uploaded_files';

    protected $guarded = ['id'];

    /** Storage location details are never serialized to API consumers. */
    protected $hidden = ['disk', 'path', 'checksum'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'scanned_at' => 'datetime',
            'archived_at' => 'datetime',
            'size' => 'integer',
        ];
    }

    public function relationships(): HasMany
    {
        return $this->hasMany(FileRelationship::class);
    }

    public function isAvailable(): bool
    {
        return $this->status === 'clean';
    }

    public function isImage(): bool
    {
        return in_array($this->extension, ['jpg', 'jpeg', 'png', 'webp'], true);
    }
}
