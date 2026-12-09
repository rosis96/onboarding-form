<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BlocklistImport extends Model
{
    use BelongsToClient, HasUlids;

    protected $table = 'blocklist_imports';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'headers' => 'array',
            'column_mapping' => 'array',
            'preserve_subdomains' => 'boolean',
            'confirmed_at' => 'datetime',
        ];
    }

    public function file(): BelongsTo
    {
        return $this->belongsTo(UploadedFile::class, 'uploaded_file_id');
    }

    public function rows(): HasMany
    {
        return $this->hasMany(BlocklistImportRow::class);
    }
}
