<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClient;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class CaseStudyPermission extends Model
{
    use BelongsToClient, HasUlids;

    protected $table = 'case_study_permissions';

    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'use_customer_name' => 'boolean',
            'use_customer_logo' => 'boolean',
            'mention_results' => 'boolean',
            'share_documents' => 'boolean',
            'share_testimonial' => 'boolean',
            'share_with_prospects' => 'boolean',
            'use_anonymized' => 'boolean',
        ];
    }
}
