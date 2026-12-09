<?php

namespace Database\Seeders;

use App\Models\ReadinessChecklistTemplate;
use Illuminate\Database\Seeder;

class ReadinessChecklistSeeder extends Seeder
{
    /**
     * Default campaign readiness checklist. Rule keys map to App\Services\ReadinessService::RULES.
     *
     * @var array<int, array{0: string, 1: string, 2: string, 3: string, 4: bool}>
     */
    private const ITEMS = [
        ['company_info', 'Company information completed', 'company_info', 'account_management', true],
        ['primary_contact', 'Primary contact confirmed', 'primary_contact', 'account_management', true],
        ['senders_approved', 'Sender profiles approved', 'senders_approved', 'infrastructure', true],
        ['sender_photos', 'Sender profile pictures available where required', 'sender_photos', 'infrastructure', false],
        ['infrastructure_info', 'Infrastructure information completed', 'infrastructure_info', 'infrastructure', true],
        ['services_defined', 'Services defined', 'services_defined', 'copywriting', true],
        ['icp_approved', 'ICP profiles approved', 'icp_approved', 'lead_research', true],
        ['job_titles', 'Target job titles confirmed', 'job_titles', 'lead_research', true],
        ['blocklist_reviewed', 'Blocklist reviewed', 'manual', 'lead_research', true],
        ['exclusion_rules', 'Exclusion rules confirmed', 'manual', 'lead_research', true],
        ['case_studies_reviewed', 'Case studies reviewed', 'case_studies_reviewed', 'copywriting', true],
        ['approved_claims', 'Approved marketing claims defined', 'approved_claims', 'copywriting', true],
        ['value_proposition', 'Value proposition approved', 'value_prop_approved', 'copywriting', true],
        ['messaging_preferences', 'Messaging preferences completed', 'messaging_completed', 'copywriting', true],
        ['reply_permissions', 'Reply-handling permissions confirmed', 'reply_permissions', 'reply_handling', true],
        ['critical_scenarios', 'Critical reply-handling scenarios approved', 'critical_scenarios', 'reply_handling', true],
        ['calendar_method', 'Calendar booking method configured', 'calendar_method', 'reply_handling', true],
        ['calendar_routing', 'Calendar routing confirmed where required', 'manual', 'reply_handling', false],
        ['qualification_criteria', 'Qualified meeting criteria approved', 'qualification_approved', 'lead_research', true],
        ['final_review', 'Final internal review completed', 'manual', 'account_management', true],
    ];

    public function run(): void
    {
        $template = ReadinessChecklistTemplate::firstOrCreate(
            ['name' => 'Default campaign readiness'],
            ['description' => 'Requirements that must be met before a client can be marked ready for launch.', 'is_default' => true],
        );

        foreach (self::ITEMS as $position => [$key, $label, $rule, $department, $blocking]) {
            $template->items()->updateOrCreate(
                ['key' => $key],
                ['label' => $label, 'rule' => $rule, 'department' => $department, 'is_blocking' => $blocking, 'position' => $position],
            );
        }
    }
}
