<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExportFile extends Model
{
    use HasUlids;

    protected $table = 'export_files';

    protected $guarded = ['id'];

    public function exportJob(): BelongsTo
    {
        return $this->belongsTo(ExportJob::class);
    }
}
