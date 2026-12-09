<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BlocklistCheckJob extends Model
{
    use BelongsToClient, HasUlids;

    protected $table = 'blocklist_check_jobs';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'column_mapping' => 'array',
            'summary' => 'array',
            'completed_at' => 'datetime',
        ];
    }

    public function file(): BelongsTo
    {
        return $this->belongsTo(UploadedFile::class, 'uploaded_file_id');
    }

    public function resultFile(): BelongsTo
    {
        return $this->belongsTo(UploadedFile::class, 'result_file_id');
    }
}
