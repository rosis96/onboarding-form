<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BlocklistImportRow extends Model
{
    protected $table = 'blocklist_import_rows';

    protected $guarded = ['id'];

    public $timestamps = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'raw' => 'array',
        ];
    }
}
