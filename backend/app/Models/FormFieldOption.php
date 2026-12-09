<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FormFieldOption extends Model
{
    protected $table = 'form_field_options';

    protected $guarded = ['id'];

    public $timestamps = false;
}
