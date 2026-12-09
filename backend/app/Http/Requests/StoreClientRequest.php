<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreClientRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->hasPermission('clients.create');
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'company_name' => ['required', 'string', 'max:255'],
            'website' => ['nullable', 'string', 'max:255'],
            'primary_contact_name' => ['nullable', 'string', 'max:255'],
            'primary_contact_email' => ['nullable', 'email', 'max:254'],
            'account_manager_id' => ['nullable', 'exists:users,id'],
            'industry' => ['nullable', 'string', 'max:255'],
            'internal_notes' => ['nullable', 'string', 'max:20000'],
            'onboarding_template_id' => ['nullable', 'exists:form_templates,id'],
            'infrastructure_template_id' => ['nullable', 'exists:form_templates,id'],
            'target_launch_date' => ['nullable', 'date'],
            'link_expires_at' => ['nullable', 'date', 'after:now'],
            'show_infrastructure_after_onboarding' => ['nullable', 'boolean'],
            'send_onboarding_invitation' => ['nullable', 'boolean'],
        ];
    }
}
