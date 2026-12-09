<?php

namespace App\Events;

use App\Models\ClientFormInstance;
use App\Models\SubmissionRevision;
use Illuminate\Foundation\Events\Dispatchable;

class FormSubmitted
{
    use Dispatchable;

    public function __construct(
        public readonly ClientFormInstance $instance,
        public readonly SubmissionRevision $revision,
        public readonly bool $isClarificationResponse,
    ) {}
}
