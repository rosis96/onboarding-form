<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FormConditionalRule extends Model
{
    protected $table = 'form_conditional_rules';

    protected $guarded = ['id'];

    public $timestamps = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'value' => 'array',
        ];
    }
}
