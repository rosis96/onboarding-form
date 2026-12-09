<?php

namespace App\Http\Resources;

use App\Models\Client;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Client
 */
class ClientResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $user = $request->user();
        $canCompany = $user && ($user->hasPermission('company.view') || $user->hasPermission('company.manage'));

        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'company_name' => $this->company_name,
            'website' => $this->website,
            'industry' => $this->industry,
            'logo_file_id' => $this->logo_file_id,
            'primary_contact_name' => $this->primary_contact_name,
            'primary_contact_email' => $this->primary_contact_email,
            'account_manager' => $this->whenLoaded('accountManager', fn () => $this->accountManager ? ['id' => $this->accountManager->id, 'name' => $this->accountManager->name] : null),
            'status' => $this->status,
            'onboarding_status' => $this->onboarding_status,
            'infrastructure_status' => $this->infrastructure_status,
            'onboarding_progress' => $this->onboarding_progress,
            'infrastructure_progress' => $this->infrastructure_progress,
            'readiness_progress' => $this->readiness_progress,
            'is_demo' => $this->is_demo,
            'show_infrastructure_after_onboarding' => (bool) $this->setting('show_infrastructure_after_onboarding', true),
            'target_launch_date' => $this->target_launch_date?->toDateString(),
            'last_activity_at' => $this->last_activity_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
            'archived_at' => $this->archived_at?->toIso8601String(),
            'deleted_at' => $this->deleted_at?->toIso8601String(),
            'open_clarifications_count' => $this->whenCounted('open_clarifications_count'),
            'company' => $this->when($canCompany && $request->routeIs('clients.show'), fn () => [
                'business_email' => $this->business_email,
                'linkedin_url' => $this->linkedin_url,
                'hq_country' => $this->hq_country,
                'hq_city' => $this->hq_city,
                'timezone' => $this->timezone,
                'company_size' => $this->company_size,
                'subsidiaries' => $this->subsidiaries,
                'company_details' => $this->company_details,
            ]),
            'assignments' => $this->whenLoaded('assignments', fn () => $this->assignments->map(fn ($a) => [
                'id' => $a->id, 'role' => $a->role, 'user' => $a->user ? ['id' => $a->user->id, 'name' => $a->user->name, 'email' => $a->user->email] : null,
            ])),
        ];
    }
}
