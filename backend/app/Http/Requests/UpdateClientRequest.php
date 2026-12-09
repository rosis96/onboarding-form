<?php

namespace App\Http\Requests;

use App\Models\Client;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateClientRequest extends FormRequest
{
    public function authorize(): bool
    {
        /** @var Client $client */
        $client = $this->route('client');

        return $this->user()->can('update-client', $client);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'company_name' => ['sometimes', 'required', 'string', 'max:255'],
            'website' => ['sometimes', 'nullable', 'string', 'max:255'],
            'business_email' => ['sometimes', 'nullable', 'email', 'max:254'],
            'linkedin_url' => ['sometimes', 'nullable', 'url', 'max:255'],
            'industry' => ['sometimes', 'nullable', 'string', 'max:255'],
            'hq_country' => ['sometimes', 'nullable', 'string', 'size:2'],
            'hq_city' => ['sometimes', 'nullable', 'string', 'max:255'],
            'timezone' => ['sometimes', 'nullable', 'timezone:all'],
            'company_size' => ['sometimes', 'nullable', 'string', 'max:32'],
            'subsidiaries' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'primary_contact_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'primary_contact_email' => ['sometimes', 'nullable', 'email', 'max:254'],
            'account_manager_id' => ['sometimes', 'nullable', 'exists:users,id'],
            'target_launch_date' => ['sometimes', 'nullable', 'date'],
            'logo_file_id' => ['sometimes', 'nullable', 'exists:uploaded_files,id'],
            'status' => ['sometimes', Rule::in(Client::STATUSES)],
            'status_note' => ['sometimes', 'nullable', 'string', 'max:255'],
            'show_infrastructure_after_onboarding' => ['sometimes', 'boolean'],
        ];
    }
}
