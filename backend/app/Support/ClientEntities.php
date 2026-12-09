<?php

namespace App\Support;

use App\Models\ApprovedClaim;
use App\Models\CalendarRoutingRule;
use App\Models\CaseStudy;
use App\Models\ClientContact;
use App\Models\ClientDomain;
use App\Models\ClientFaq;
use App\Models\ClientReplyScenario;
use App\Models\EmailInfrastructure;
use App\Models\EscalationContact;
use App\Models\IcpExampleCompany;
use App\Models\IcpProfile;
use App\Models\InternalNote;
use App\Models\MeetingHost;
use App\Models\MeetingPreference;
use App\Models\MeetingQualificationRule;
use App\Models\MeetingScenario;
use App\Models\MessagingProfile;
use App\Models\MessagingRestriction;
use App\Models\ReplyHandlingSetting;
use App\Models\SenderProfile;
use App\Models\Service;
use App\Models\ValueProposition;
use Illuminate\Validation\Rule;

/**
 * Registry of client-owned record types exposed through the generic CRUD API
 * (/api/v1/clients/{client}/records/{entity}). Each entry declares its permission area,
 * validation rules, eager loads, searchable and sortable columns.
 */
final class ClientEntities
{
    /**
     * @return array<string, array{model: class-string, area: string, label: string, rules: array<string, mixed>, with?: array<int, string>, search?: array<int, string>, sort?: array<int, string>, approval?: bool, singleton?: bool, permission_view?: string, permission_manage?: string, filters?: array<int, string>}>
     */
    public static function all(): array
    {
        $approval = ['approval_status' => ['sometimes', Rule::in(['pending', 'approved', 'rejected', 'changes_requested'])]];
        $text = ['nullable', 'string', 'max:20000'];
        $str = ['nullable', 'string', 'max:255'];
        $money = ['nullable', 'numeric', 'min:0', 'max:999999999999'];
        $bool = ['nullable', 'boolean'];
        $id = fn (string $table) => ['nullable', 'string', Rule::exists($table, 'id')];

        return [
            'contacts' => [
                'model' => ClientContact::class, 'area' => 'contacts', 'label' => 'Contact',
                'rules' => [
                    'first_name' => ['required', 'string', 'max:255'], 'last_name' => $str, 'job_title' => $str,
                    'email' => ['nullable', 'email', 'max:254'], 'phone' => ['nullable', 'string', 'max:50'],
                    'roles' => ['nullable', 'array'], 'roles.*' => ['string', Rule::in(['primary', 'approval', 'technical_escalation', 'urgent', 'campaign_updates', 'billing', 'other'])],
                    'is_primary' => $bool, 'preferred_channel' => $str, 'preferred_hours' => $str, 'receives_campaign_updates' => $bool, 'notes' => $text,
                ],
                'search' => ['first_name', 'last_name', 'email', 'job_title'], 'sort' => ['first_name', 'created_at'],
            ],
            'senders' => [
                'model' => SenderProfile::class, 'area' => 'senders', 'label' => 'Sender profile', 'approval' => true,
                'rules' => [
                    'first_name' => ['required', 'string', 'max:255'], 'last_name' => $str, 'display_name' => $str, 'job_title' => $str,
                    'email' => ['nullable', 'email', 'max:254'], 'linkedin_url' => ['nullable', 'url', 'max:255'],
                    'photo_file_id' => $id('uploaded_files'), 'phone' => ['nullable', 'string', 'max:50'], 'email_signature' => $text,
                    'bio' => $text, 'brand' => $str, 'services_represented' => ['nullable', 'array'], 'attends_meetings' => $bool,
                    'name_usage_allowed' => $bool, 'photo_usage_allowed' => $bool, 'restrictions' => $text,
                    'status' => ['sometimes', Rule::in(['pending', 'active', 'inactive'])],
                ] + $approval,
                'with' => ['authorizations', 'photo'], 'search' => ['first_name', 'last_name', 'email', 'job_title'],
                'sort' => ['first_name', 'created_at', 'approval_status'], 'filters' => ['approval_status', 'status'],
            ],
            'domains' => [
                'model' => ClientDomain::class, 'area' => 'infrastructure', 'label' => 'Domain',
                'rules' => ['domain' => ['required', 'string', 'max:255'], 'type' => ['required', Rule::in(['primary', 'secondary', 'sending', 'do_not_use'])], 'notes' => $text, 'status' => ['sometimes', Rule::in(['pending', 'verified', 'in_use', 'retired'])]],
                'search' => ['domain'], 'sort' => ['domain', 'type', 'created_at'], 'filters' => ['type'],
            ],
            'email-infrastructure' => [
                'model' => EmailInfrastructure::class, 'area' => 'infrastructure', 'label' => 'Email infrastructure', 'singleton' => true,
                'rules' => [
                    'email_provider' => ['nullable', Rule::in(['google_workspace', 'microsoft_365', 'other'])], 'email_provider_other' => $str,
                    'existing_infrastructure' => $text, 'sending_platform' => $str, 'crm' => $str, 'previously_ran_cold_outreach' => $bool,
                    'campaigns_currently_running' => $bool, 'previous_deliverability_issues' => $text, 'domain_restrictions' => $text,
                    'sending_restrictions' => $text, 'previous_tools' => $text, 'what_worked' => $text, 'what_did_not_work' => $text,
                    'has_existing_lead_lists' => $bool, 'has_existing_suppression_lists' => $bool, 'excluded_domains_or_inboxes' => $text,
                    'notes' => $text, 'readiness_status' => ['sometimes', Rule::in(['pending', 'in_progress', 'ready', 'blocked'])], 'internal_readiness_notes' => $text,
                ],
            ],
            'services' => [
                'model' => Service::class, 'area' => 'services', 'label' => 'Service', 'approval' => true,
                'rules' => [
                    'name' => ['required', 'string', 'max:255'], 'category' => $str, 'description' => $text, 'priority' => ['nullable', Rule::in(['primary', 'high', 'medium', 'low'])],
                    'landing_url' => ['nullable', 'url', 'max:255'], 'target_customers' => $text, 'industries' => ['nullable', 'array'],
                    'included' => $text, 'excluded' => $text, 'deliverables' => $text, 'delivery_timeline' => $str, 'engagement_process' => $text,
                    'customer_resources' => $text, 'currency' => ['nullable', 'string', 'size:3'], 'starting_price' => $money,
                    'average_project_value' => $money, 'minimum_budget' => $money, 'pricing_model' => $str, 'contract_length' => $str,
                    'engagement_type' => ['nullable', Rule::in(['recurring', 'one_time', 'both'])],
                    'pricing_disclosure' => ['nullable', Rule::in(['never', 'range_only', 'starting_price', 'full', 'with_approval'])],
                    'discount_restrictions' => $text, 'differentiators' => $text, 'status' => ['sometimes', Rule::in(['active', 'inactive'])],
                    'outcomes' => ['sometimes', 'array', 'max:50'], 'outcomes.*.horizon' => ['required', 'string', 'max:30'], 'outcomes.*.description' => ['required', 'string', 'max:5000'],
                    'offers' => ['sometimes', 'array', 'max:10'], 'offers.*.type' => ['required', 'string', 'max:30'], 'offers.*.description' => $text, 'offers.*.conditions' => $text, 'offers.*.is_active' => $bool,
                    'icp_profile_ids' => ['sometimes', 'array'], 'icp_profile_ids.*' => ['string'],
                ] + $approval,
                'with' => ['outcomes', 'offers', 'icpProfiles:id,name'], 'search' => ['name', 'category', 'description'],
                'sort' => ['name', 'priority', 'created_at', 'position'], 'filters' => ['approval_status', 'status'],
            ],
            'icps' => [
                'model' => IcpProfile::class, 'area' => 'icp', 'label' => 'ICP profile', 'approval' => true,
                'rules' => [
                    'name' => ['required', 'string', 'max:255'], 'description' => $text, 'priority' => ['nullable', Rule::in(['primary', 'high', 'medium', 'low'])],
                    'business_model' => $str, 'employee_min' => ['nullable', 'integer', 'min:0'], 'employee_max' => ['nullable', 'integer', 'min:0'],
                    'currency' => ['nullable', 'string', 'size:3'], 'revenue_min' => $money, 'revenue_max' => $money, 'minimum_budget' => $money,
                    'company_maturity' => $str, 'funding_stages' => ['nullable', 'array'], 'ownership_types' => ['nullable', 'array'],
                    'technologies' => ['nullable', 'array'], 'certifications' => ['nullable', 'array'], 'characteristics' => $text,
                    'seniority_levels' => ['nullable', 'array'], 'departments' => ['nullable', 'array'], 'pain_points' => ['nullable', 'array'],
                    'qualification' => ['nullable', 'array'], 'intelligence' => ['nullable', 'array'],
                    'industries' => ['sometimes', 'array'], 'industries.*.name' => ['required', 'string', 'max:255'], 'industries.*.type' => ['required', Rule::in(['target', 'sub', 'exclude'])],
                    'locations' => ['sometimes', 'array'], 'locations.*.type' => ['required', Rule::in(['country', 'region', 'city'])], 'locations.*.value' => ['required', 'string', 'max:255'], 'locations.*.is_included' => ['required', 'boolean'],
                    'job_titles' => ['sometimes', 'array'], 'job_titles.*.title' => ['required', 'string', 'max:255'], 'job_titles.*.category' => ['required', 'string', 'max:30'],
                    'buying_signals' => ['sometimes', 'array'], 'buying_signals.*.signal' => ['required', 'string', 'max:255'], 'buying_signals.*.details' => $text,
                    'exclusions' => ['sometimes', 'array'], 'exclusions.*.type' => ['required', 'string', 'max:30'], 'exclusions.*.value' => ['required', 'string', 'max:500'],
                    'service_ids' => ['sometimes', 'array'], 'service_ids.*' => ['string'],
                ] + $approval,
                'with' => ['industries', 'locations', 'jobTitles', 'buyingSignals', 'exclusions', 'services:id,name'],
                'search' => ['name', 'description'], 'sort' => ['name', 'priority', 'created_at', 'position'], 'filters' => ['approval_status'],
            ],
            'example-companies' => [
                'model' => IcpExampleCompany::class, 'area' => 'icp', 'label' => 'Example company',
                'rules' => ['name' => ['required', 'string', 'max:255'], 'website' => $str, 'linkedin_url' => ['nullable', 'url', 'max:255'], 'reason' => $text, 'notes' => $text, 'icp_profile_id' => $id('icp_profiles'), 'service_id' => $id('services')],
                'search' => ['name', 'website'], 'sort' => ['name', 'created_at'], 'filters' => ['icp_profile_id'],
            ],
            'case-studies' => [
                'model' => CaseStudy::class, 'area' => 'case_studies', 'label' => 'Case study', 'approval' => true,
                'rules' => [
                    'title' => ['required', 'string', 'max:255'], 'customer_name' => $str, 'customer_website' => $str, 'customer_linkedin_url' => ['nullable', 'url', 'max:255'],
                    'customer_logo_file_id' => $id('uploaded_files'), 'industry' => $str, 'company_size' => $str, 'initial_problem' => $text, 'challenges' => $text,
                    'solution' => $text, 'scope_of_work' => $text, 'implementation_process' => $text, 'project_duration' => $str, 'short_term_outcomes' => $text,
                    'long_term_outcomes' => $text, 'testimonial' => $text, 'public_url' => ['nullable', 'url', 'max:255'], 'additional_evidence' => $text, 'internal_notes' => $text,
                    'visibility' => ['sometimes', Rule::in(CaseStudy::VISIBILITIES)],
                    'results' => ['sometimes', 'array', 'max:50'], 'results.*.metric_type' => ['required', 'string', 'max:30'], 'results.*.description' => ['required', 'string', 'max:5000'],
                    'results.*.is_estimate' => $bool, 'results.*.approved_for_external_use' => $bool,
                    'permissions' => ['sometimes', 'array'], 'permissions.*' => ['boolean'],
                    'service_ids' => ['sometimes', 'array'], 'service_ids.*' => ['string'], 'icp_profile_ids' => ['sometimes', 'array'], 'icp_profile_ids.*' => ['string'],
                ] + $approval,
                'with' => ['results', 'permissions', 'services:id,name', 'icpProfiles:id,name'], 'search' => ['title', 'customer_name', 'industry'],
                'sort' => ['title', 'created_at', 'approval_status', 'visibility'], 'filters' => ['approval_status', 'visibility'],
            ],
            'value-propositions' => [
                'model' => ValueProposition::class, 'area' => 'messaging', 'label' => 'Value proposition', 'approval' => true,
                'rules' => ['name' => ['required', 'string', 'max:255'], 'service_id' => $id('services'), 'icp_profile_id' => $id('icp_profiles'), 'primary_value_proposition' => $text, 'one_sentence_offer' => $text, 'answers' => ['nullable', 'array']] + $approval,
                'with' => ['service:id,name', 'icpProfile:id,name'], 'search' => ['name', 'primary_value_proposition'], 'sort' => ['name', 'created_at'], 'filters' => ['approval_status'],
            ],
            'messaging-profiles' => [
                'model' => MessagingProfile::class, 'area' => 'messaging', 'label' => 'Messaging profile', 'approval' => true,
                'rules' => ['name' => ['required', 'string', 'max:255'], 'tone' => $str, 'brand_voice' => $str, 'writing_style' => $str, 'preferred_cta' => $str, 'permissions' => ['nullable', 'array'], 'guidelines' => ['nullable', 'array'], 'advanced' => ['nullable', 'array']] + $approval,
                'search' => ['name'], 'sort' => ['name', 'created_at'],
            ],
            'approved-claims' => [
                'model' => ApprovedClaim::class, 'area' => 'messaging', 'label' => 'Claim', 'approval' => true,
                'rules' => ['claim' => ['required', 'string', 'max:5000'], 'type' => ['required', Rule::in(['approved', 'prohibited'])], 'origin' => ['sometimes', 'string', 'max:30'], 'context' => $text, 'case_study_id' => $id('case_studies')] + $approval,
                'search' => ['claim'], 'sort' => ['created_at', 'type'], 'filters' => ['type', 'approval_status'],
            ],
            'messaging-restrictions' => [
                'model' => MessagingRestriction::class, 'area' => 'messaging', 'label' => 'Messaging restriction',
                'rules' => ['type' => ['required', Rule::in(['avoid_word', 'restricted_term', 'approved_term', 'legal', 'industry', 'other'])], 'value' => ['required', 'string', 'max:1000'], 'notes' => $text],
                'search' => ['value'], 'sort' => ['type', 'created_at'], 'filters' => ['type'],
            ],
            'reply-scenarios' => [
                'model' => ClientReplyScenario::class, 'area' => 'reply_handling', 'label' => 'Reply scenario', 'approval' => true,
                'rules' => [
                    'title' => ['required', 'string', 'max:255'], 'example_message' => $text, 'reply_scenario_template_id' => $id('reply_scenario_templates'),
                    'handling_method' => ['nullable', Rule::in(['respond_independently', 'guide_to_meeting', 'share_information', 'share_document', 'ask_qualifying_questions', 'schedule_follow_up', 'forward_to_client', 'request_approval', 'close_conversation', 'apply_suppression', 'custom'])],
                    'approved_response' => $text, 'instructions' => $text, 'service_id' => $id('services'), 'icp_profile_id' => $id('icp_profiles'),
                    'escalation_contact_id' => $id('escalation_contacts'), 'escalation_contact_text' => $str, 'follow_up_timing' => $str,
                ] + $approval,
                'with' => ['template:id,key,is_essential', 'service:id,name', 'icpProfile:id,name', 'escalationContact:id,name,email'],
                'search' => ['title', 'approved_response'], 'sort' => ['position', 'title', 'created_at'], 'filters' => ['approval_status', 'handling_method'],
            ],
            'meeting-scenarios' => [
                'model' => MeetingScenario::class, 'area' => 'calendars', 'label' => 'Meeting scenario', 'approval' => true,
                'rules' => ['title' => ['required', 'string', 'max:255'], 'handling_method' => $str, 'instructions' => $text, 'escalation_contact_text' => $str, 'reply_scenario_template_id' => $id('reply_scenario_templates')] + $approval,
                'search' => ['title'], 'sort' => ['position', 'title'], 'filters' => ['approval_status'],
            ],
            'faqs' => [
                'model' => ClientFaq::class, 'area' => 'reply_handling', 'label' => 'FAQ', 'approval' => true,
                'rules' => ['question' => ['required', 'string', 'max:5000'], 'answer' => $text, 'category' => $str, 'service_id' => $id('services'), 'icp_profile_id' => $id('icp_profiles'), 'visibility' => ['sometimes', Rule::in(['internal', 'external'])], 'notes' => $text] + $approval,
                'with' => ['service:id,name', 'icpProfile:id,name'], 'search' => ['question', 'answer', 'category'], 'sort' => ['category', 'created_at', 'position'], 'filters' => ['category', 'approval_status', 'visibility'],
            ],
            'escalation-contacts' => [
                'model' => EscalationContact::class, 'area' => 'reply_handling', 'label' => 'Escalation contact',
                'rules' => ['type' => ['required', Rule::in(['technical', 'commercial', 'urgent', 'reply_handler', 'other'])], 'name' => ['required', 'string', 'max:255'], 'email' => ['nullable', 'email', 'max:254'], 'phone' => ['nullable', 'string', 'max:50'], 'client_contact_id' => $id('client_contacts'), 'notes' => $text],
                'search' => ['name', 'email'], 'sort' => ['type', 'name'], 'filters' => ['type'],
            ],
            'reply-settings' => [
                'model' => ReplyHandlingSetting::class, 'area' => 'reply_handling', 'label' => 'Reply-handling settings', 'singleton' => true,
                'rules' => ['settings' => ['nullable', 'array']],
            ],
            'meeting-hosts' => [
                'model' => MeetingHost::class, 'area' => 'calendars', 'label' => 'Meeting host',
                'rules' => ['name' => ['required', 'string', 'max:255'], 'email' => ['nullable', 'email', 'max:254'], 'job_title' => $str, 'client_contact_id' => $id('client_contacts'), 'sender_profile_id' => $id('sender_profiles'), 'is_active' => $bool],
                'search' => ['name', 'email'], 'sort' => ['name', 'created_at'],
            ],
            'meeting-preferences' => [
                'model' => MeetingPreference::class, 'area' => 'calendars', 'label' => 'Meeting preferences',
                'rules' => [
                    'meeting_host_id' => $id('meeting_hosts'), 'host_name' => $str, 'host_email' => ['nullable', 'email', 'max:254'],
                    'duration_minutes' => ['nullable', 'integer', 'min:5', 'max:480'], 'platform' => $str, 'timezone' => ['nullable', 'timezone:all'],
                    'available_days' => ['nullable', 'array'], 'available_days.*' => [Rule::in(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])],
                    'preferred_hours' => $str, 'minimum_notice_hours' => ['nullable', 'integer', 'min:0', 'max:720'], 'max_per_day' => ['nullable', 'integer', 'min:0', 'max:100'],
                    'max_per_week' => ['nullable', 'integer', 'min:0', 'max:500'], 'buffer_minutes' => ['nullable', 'integer', 'min:0', 'max:240'],
                    'allow_same_day' => $bool, 'allow_weekends' => $bool, 'details' => ['nullable', 'array'],
                ],
                'with' => ['meetingHost:id,name'], 'sort' => ['created_at'],
            ],
            'qualification-rules' => [
                'model' => MeetingQualificationRule::class, 'area' => 'qualification', 'label' => 'Qualification rule', 'approval' => true,
                'rules' => [
                    'name' => ['required', 'string', 'max:255'], 'service_id' => $id('services'), 'icp_profile_id' => $id('icp_profiles'), 'qualified_definition' => $text,
                    'minimum_company_size' => $str, 'minimum_budget' => $money, 'currency' => ['nullable', 'string', 'size:3'],
                    'requires_purchasing_authority' => $bool, 'requires_immediate_need' => $bool, 'exploratory_acceptable' => $bool,
                    'influencers_acceptable' => $bool, 'non_decision_makers_acceptable' => $bool, 'details' => ['nullable', 'array'],
                ] + $approval,
                'with' => ['service:id,name', 'icpProfile:id,name'], 'search' => ['name', 'qualified_definition'], 'sort' => ['name', 'created_at'], 'filters' => ['approval_status'],
            ],
            'routing-rules' => [
                'model' => CalendarRoutingRule::class, 'area' => 'calendars', 'label' => 'Routing rule',
                'rules' => [
                    'name' => ['required', 'string', 'max:255'], 'priority' => ['nullable', 'integer', 'min:0', 'max:10000'], 'match' => ['nullable', Rule::in(['all', 'any'])],
                    'conditions' => ['nullable', 'array', 'max:20'], 'conditions.*.attribute' => ['required', Rule::in(['industry', 'country', 'region', 'company_size', 'employee_count', 'service', 'icp', 'seniority', 'job_title', 'deal_size'])],
                    'conditions.*.operator' => ['required', Rule::in(['equals', 'not_equals', 'contains', 'in', 'greater_than', 'less_than'])], 'conditions.*.value' => ['required'],
                    'target_connection_id' => $id('calendar_connections'), 'target_host_id' => $id('meeting_hosts'), 'fallback_connection_id' => $id('calendar_connections'),
                    'is_fallback_rule' => $bool, 'is_enabled' => $bool,
                ],
                'with' => ['targetConnection:id,display_name,provider', 'fallbackConnection:id,display_name,provider', 'targetHost:id,name'],
                'sort' => ['priority', 'name'],
            ],
            'notes' => [
                'model' => InternalNote::class, 'area' => 'notes', 'label' => 'Internal note',
                'permission_view' => Permissions::NOTES_VIEW, 'permission_manage' => Permissions::NOTES_MANAGE,
                'rules' => [
                    'title' => $str, 'body' => ['required', 'string', 'max:20000'], 'department' => ['nullable', Rule::in(['account_management', 'infrastructure', 'lead_research', 'copywriting', 'reply_handling', 'general'])],
                    'type' => ['nullable', Rule::in(['observation', 'instruction', 'issue', 'strategy', 'follow_up', 'department'])], 'is_pinned' => $bool,
                    'is_task' => $bool, 'due_at' => ['nullable', 'date'], 'completed' => $bool, 'related_section' => ['nullable', 'string', 'max:100'],
                ],
                'with' => ['author:id,name'], 'search' => ['title', 'body'], 'sort' => ['created_at', 'due_at', 'is_pinned'], 'filters' => ['department', 'type', 'is_task'],
            ],
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function get(string $slug): ?array
    {
        return self::all()[$slug] ?? null;
    }
}
