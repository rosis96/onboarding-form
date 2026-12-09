<?php

namespace Database\Seeders\Data;

use Database\Seeders\Data\FieldBuilder as F;

/**
 * Default "Client onboarding" form: company, contacts, sender identities, infrastructure, approvals.
 */
final class OnboardingTemplate
{
    /**
     * @return array<string, mixed>
     */
    public static function schema(): array
    {
        return [
            'title' => 'Client onboarding',
            'description' => 'Tell us about your company, your team and the people we will send outreach on behalf of. It takes about 15 minutes. Your progress saves automatically.',
            'settings' => [
                'confirmation_title' => 'Thank you, your onboarding is submitted',
                'confirmation_message' => 'Your account manager has been notified and will review your information. We will reach out if anything needs clarification.',
                'review_intro' => 'Please review your answers before submitting. You can edit any section from here.',
            ],
            'sections' => [
                self::company(),
                self::contacts(),
                self::senders(),
                self::infrastructure(),
                self::communication(),
                self::confirmation(),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function company(): array
    {
        $client = fn (string $attribute) => F::map($attribute, 'client');

        return [
            'key' => 'company',
            'title' => 'Company information',
            'description' => 'Basic details about your company.',
            'settings' => ['icon' => 'building'],
            'fields' => [
                F::field('company_name', 'short_text', 'Company name', ['required' => true, 'entity_mapping' => $client('company_name'), 'departments' => ['account_management']]),
                F::field('company_website', 'url', 'Company website', ['required' => true, 'placeholder' => 'https://example.com', 'entity_mapping' => $client('website')]),
                F::field('company_logo', 'image', 'Company logo', [
                    'description' => 'PNG, JPG or WebP. A square or horizontal logo works best.',
                    'validation' => F::files(F::IMAGES, 5, 1),
                    'entity_mapping' => $client('logo_file_id'),
                ]),
                F::field('business_email', 'email', 'Primary business email', ['placeholder' => 'hello@example.com', 'entity_mapping' => $client('business_email')]),
                F::field('company_linkedin', 'url', 'Company LinkedIn URL', ['placeholder' => 'https://www.linkedin.com/company/…', 'entity_mapping' => $client('linkedin_url')]),
                F::field('industry', 'short_text', 'Industry', ['placeholder' => 'e.g. B2B SaaS, Manufacturing, IT Services', 'entity_mapping' => $client('industry')]),
                F::field('hq_country', 'country', 'Headquarters country', ['entity_mapping' => $client('hq_country')]),
                F::field('hq_city', 'short_text', 'Headquarters city', ['entity_mapping' => $client('hq_city')]),
                F::field('company_timezone', 'timezone', 'Company time zone', ['entity_mapping' => $client('timezone')]),
                F::field('company_size', 'select', 'Company size', [
                    'options' => F::options(['1-10' => '1–10 employees', '11-50' => '11–50 employees', '51-200' => '51–200 employees', '201-500' => '201–500 employees', '501-1000' => '501–1,000 employees', '1000+' => '1,000+ employees']),
                    'entity_mapping' => $client('company_size'),
                ]),
                F::field('subsidiaries', 'long_text', 'Additional brands or subsidiaries', [
                    'visibility' => 'advanced',
                    'description' => 'List any other brands, trading names or subsidiaries we may represent.',
                    'entity_mapping' => $client('subsidiaries'),
                ]),
                F::field('company_description', 'long_text', 'Short company description', ['visibility' => 'advanced', 'entity_mapping' => $client('company_details.description')]),
                F::field('year_founded', 'number', 'Year founded', ['visibility' => 'advanced', 'validation' => ['min' => 1800, 'max' => 2100], 'entity_mapping' => $client('company_details.year_founded')]),
                F::field('other_locations', 'tags', 'Other office locations', ['visibility' => 'advanced', 'entity_mapping' => $client('company_details.other_locations')]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function contacts(): array
    {
        $client = fn (string $attribute) => F::map($attribute, 'client');

        return [
            'key' => 'contacts',
            'title' => 'Points of contact',
            'description' => 'Who should we work with day to day? Add your primary contact first, then anyone else involved.',
            'settings' => ['icon' => 'users'],
            'fields' => [
                F::field('contacts', 'repeatable_group', 'Contacts', [
                    'required' => true,
                    'validation' => ['min_items' => 1, 'max_items' => 20],
                    'settings' => ['item_label' => 'Contact', 'add_label' => 'Add another contact'],
                    'entity_mapping' => ['entity' => 'client_contacts'],
                    'departments' => ['account_management'],
                    'fields' => [
                        F::field('first_name', 'short_text', 'First name', ['required' => true, 'entity_mapping' => F::map('first_name')]),
                        F::field('last_name', 'short_text', 'Last name', ['required' => true, 'entity_mapping' => F::map('last_name')]),
                        F::field('job_title', 'short_text', 'Job title', ['entity_mapping' => F::map('job_title')]),
                        F::field('email', 'email', 'Email address', ['required' => true, 'entity_mapping' => F::map('email')]),
                        F::field('phone', 'phone', 'Phone number', ['entity_mapping' => F::map('phone')]),
                        F::field('is_primary', 'toggle', 'This is our primary point of contact', ['entity_mapping' => F::map('is_primary')]),
                        F::field('roles', 'checkboxes', 'Responsibilities', [
                            'description' => 'Select everything this person is responsible for.',
                            'options' => F::options([
                                'campaign_approval' => 'Approves campaign messaging',
                                'technical_escalation' => 'Technical escalations',
                                'urgent_issues' => 'Urgent issues',
                                'escalation' => 'General escalations',
                                'billing' => 'Billing',
                                'meetings' => 'Attends sales meetings',
                            ]),
                            'entity_mapping' => F::map('roles'),
                        ]),
                        F::field('preferred_channel', 'select', 'Preferred communication channel', [
                            'options' => F::options(['email' => 'Email', 'slack' => 'Slack', 'phone' => 'Phone', 'whatsapp' => 'WhatsApp', 'teams' => 'Microsoft Teams']),
                            'entity_mapping' => F::map('preferred_channel'),
                        ]),
                        F::field('preferred_hours', 'short_text', 'Preferred communication hours', ['placeholder' => 'e.g. Mon–Fri, 9am–5pm EST', 'entity_mapping' => F::map('preferred_hours')]),
                        F::field('receives_campaign_updates', 'toggle', 'Send campaign updates to this person', ['entity_mapping' => F::map('receives_campaign_updates')]),
                    ],
                ]),
                F::field('campaign_update_emails', 'tags', 'Other email addresses that should receive campaign updates', [
                    'visibility' => 'advanced',
                    'placeholder' => 'Type an email and press Enter',
                    'entity_mapping' => $client('company_details.communication.additional_update_recipients'),
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function senders(): array
    {
        return [
            'key' => 'senders',
            'title' => 'Sender identities',
            'description' => 'The founders, executives or sales representatives whose names Revcadence may use for cold outreach.',
            'settings' => ['icon' => 'mail'],
            'fields' => [
                F::field('senders_info', 'info', 'About sender identities', [
                    'settings' => ['content' => 'We never need email account passwords. Only add people who have agreed to have their name and professional identity used for outreach on your behalf.'],
                ]),
                F::field('sender_profiles', 'repeatable_group', 'Sender profiles', [
                    'required' => true,
                    'validation' => ['min_items' => 1, 'max_items' => 25],
                    'settings' => ['item_label' => 'Sender', 'add_label' => 'Add another sender', 'duplicable' => true],
                    'entity_mapping' => ['entity' => 'sender_profiles'],
                    'departments' => ['infrastructure', 'copywriting'],
                    'fields' => [
                        F::field('first_name', 'short_text', 'First name', ['required' => true, 'entity_mapping' => F::map('first_name')]),
                        F::field('last_name', 'short_text', 'Last name', ['required' => true, 'entity_mapping' => F::map('last_name')]),
                        F::field('display_name', 'short_text', 'Preferred display name', ['placeholder' => 'How their name appears in the inbox', 'entity_mapping' => F::map('display_name')]),
                        F::field('job_title', 'short_text', 'Job title', ['required' => true, 'entity_mapping' => F::map('job_title')]),
                        F::field('email', 'email', 'Official company email', ['required' => true, 'entity_mapping' => F::map('email')]),
                        F::field('linkedin_url', 'url', 'LinkedIn profile URL', ['entity_mapping' => F::map('linkedin_url')]),
                        F::field('photo', 'image', 'Professional profile picture', [
                            'description' => 'A clear, professional headshot. You can crop it after uploading.',
                            'validation' => F::files(F::IMAGES, 5, 1),
                            'settings' => ['crop_aspect' => 1],
                            'entity_mapping' => F::map('photo_file_id'),
                        ]),
                        F::field('phone', 'phone', 'Phone number (if applicable)', ['entity_mapping' => F::map('phone')]),
                        F::field('email_signature', 'long_text', 'Email signature', ['entity_mapping' => F::map('email_signature')]),
                        F::field('bio', 'long_text', 'Short professional biography', ['entity_mapping' => F::map('bio')]),
                        F::field('brand', 'short_text', 'Company or brand represented', ['entity_mapping' => F::map('brand')]),
                        F::field('services_represented', 'tags', 'Services represented', ['entity_mapping' => F::map('services_represented')]),
                        F::field('attends_meetings', 'yes_no', 'Does this person attend sales meetings?', ['entity_mapping' => F::map('attends_meetings')]),
                        F::field('name_usage_allowed', 'yes_no', 'Can their name be used for cold outreach?', ['required' => true, 'entity_mapping' => F::map('name_usage_allowed')]),
                        F::field('photo_usage_allowed', 'yes_no', 'Can their picture be used for cold outreach?', ['entity_mapping' => F::map('photo_usage_allowed')]),
                        F::field('restrictions', 'long_text', 'Identity-specific restrictions', ['placeholder' => 'Anything we should never do or say when using this identity', 'entity_mapping' => F::map('restrictions')]),
                        F::field('authorization_confirmed', 'consent', 'I confirm this person has authorized Revcadence to use their name and professional identity for outreach.', [
                            'required' => true,
                            'settings' => ['consent_text' => 'Authorization is recorded with the date and time of submission.'],
                            'entity_mapping' => F::map('authorization.confirmed'),
                        ]),
                    ],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function infrastructure(): array
    {
        $infra = fn (string $attribute) => F::map($attribute, 'email_infrastructure');
        $previous = F::when('previously_ran_cold_outreach', 'equals', 'yes');

        return [
            'key' => 'email_infrastructure',
            'title' => 'Email infrastructure',
            'description' => 'Help us prepare sending infrastructure that protects your primary domain.',
            'settings' => ['icon' => 'server'],
            'fields' => [
                F::field('domains', 'repeatable_group', 'Company domains', [
                    'required' => true,
                    'description' => 'Add your primary company domain and any existing secondary domains.',
                    'validation' => ['min_items' => 1, 'max_items' => 30],
                    'settings' => ['item_label' => 'Domain', 'add_label' => 'Add another domain'],
                    'entity_mapping' => ['entity' => 'client_domains'],
                    'departments' => ['infrastructure'],
                    'fields' => [
                        F::field('domain', 'short_text', 'Domain', ['required' => true, 'placeholder' => 'example.com', 'entity_mapping' => F::map('domain')]),
                        F::field('type', 'select', 'Domain type', [
                            'required' => true,
                            'options' => F::options(['primary' => 'Primary company domain', 'secondary' => 'Existing secondary domain', 'do_not_use' => 'Do not use for outreach']),
                            'entity_mapping' => F::map('type'),
                        ]),
                        F::field('notes', 'short_text', 'Notes', ['entity_mapping' => F::map('notes')]),
                    ],
                ]),
                F::field('email_provider', 'radio', 'Email provider', [
                    'required' => true,
                    'options' => F::options(['google_workspace' => 'Google Workspace', 'microsoft_365' => 'Microsoft 365', 'other' => 'Other']),
                    'entity_mapping' => $infra('email_provider'),
                    'departments' => ['infrastructure'],
                ]),
                F::field('email_provider_other', 'short_text', 'Which email provider?', [
                    'conditions' => F::when('email_provider', 'equals', 'other'),
                    'entity_mapping' => $infra('email_provider_other'),
                ]),
                F::field('existing_infrastructure', 'long_text', 'Existing outbound email infrastructure', ['placeholder' => 'Secondary domains, inboxes, warm-up tools…', 'entity_mapping' => $infra('existing_infrastructure')]),
                F::field('sending_platform', 'short_text', 'Existing email sending platform', ['placeholder' => 'e.g. Instantly, Smartlead, Outreach', 'entity_mapping' => $infra('sending_platform')]),
                F::field('crm', 'short_text', 'Existing CRM', ['placeholder' => 'e.g. HubSpot, Salesforce, Pipedrive', 'entity_mapping' => $infra('crm')]),
                F::field('previously_ran_cold_outreach', 'yes_no', 'Have you previously run cold outreach campaigns?', ['entity_mapping' => $infra('previously_ran_cold_outreach')]),
                F::field('previous_tools', 'long_text', 'Which tools were used?', ['conditions' => $previous, 'entity_mapping' => $infra('previous_tools')]),
                F::field('what_worked', 'long_text', 'What worked well?', ['conditions' => $previous, 'entity_mapping' => $infra('what_worked')]),
                F::field('what_did_not_work', 'long_text', 'What did not work?', ['conditions' => $previous, 'entity_mapping' => $infra('what_did_not_work')]),
                F::field('had_deliverability_problems', 'yes_no', 'Were there any deliverability problems?', ['conditions' => $previous]),
                F::field('has_existing_lead_lists', 'yes_no', 'Are there existing lead lists?', ['conditions' => $previous, 'entity_mapping' => $infra('has_existing_lead_lists')]),
                F::field('has_existing_suppression_lists', 'yes_no', 'Are there existing suppression lists?', ['conditions' => $previous, 'entity_mapping' => $infra('has_existing_suppression_lists')]),
                F::field('excluded_domains_or_inboxes', 'long_text', 'Are there domains or inboxes that should not be used?', ['conditions' => $previous, 'entity_mapping' => $infra('excluded_domains_or_inboxes')]),
                F::field('campaigns_currently_running', 'yes_no', 'Are campaigns currently running?', ['entity_mapping' => $infra('campaigns_currently_running')]),
                F::field('previous_deliverability_issues', 'long_text', 'Previous deliverability issues', ['visibility' => 'advanced', 'entity_mapping' => $infra('previous_deliverability_issues')]),
                F::field('domain_restrictions', 'long_text', 'Existing domain restrictions', ['visibility' => 'advanced', 'entity_mapping' => $infra('domain_restrictions')]),
                F::field('sending_restrictions', 'long_text', 'Existing email sending restrictions', ['visibility' => 'advanced', 'entity_mapping' => $infra('sending_restrictions')]),
                F::field('infrastructure_notes', 'long_text', 'Infrastructure-related notes', ['visibility' => 'advanced', 'entity_mapping' => $infra('notes')]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function communication(): array
    {
        $comm = fn (string $key) => F::map("company_details.communication.{$key}", 'client');

        return [
            'key' => 'communication',
            'title' => 'Communication and approvals',
            'description' => 'How we keep you updated and who signs off on campaigns.',
            'settings' => ['icon' => 'message-square'],
            'fields' => [
                F::field('communication_channel', 'select', 'Preferred communication channel', [
                    'options' => F::options(['email' => 'Email', 'slack' => 'Slack (shared channel)', 'teams' => 'Microsoft Teams', 'phone' => 'Phone', 'whatsapp' => 'WhatsApp']),
                    'entity_mapping' => $comm('channel'),
                ]),
                F::field('reporting_frequency', 'select', 'Preferred reporting frequency', [
                    'options' => F::options(['weekly' => 'Weekly', 'biweekly' => 'Every two weeks', 'monthly' => 'Monthly']),
                    'entity_mapping' => $comm('reporting_frequency'),
                ]),
                F::field('update_recipients', 'tags', 'Campaign update recipients', ['placeholder' => 'Email addresses', 'entity_mapping' => $comm('update_recipients')]),
                F::field('messaging_approver', 'short_text', 'Person responsible for approving messaging', ['placeholder' => 'Name and email', 'entity_mapping' => $comm('messaging_approver')]),
                F::field('technical_escalation_contact', 'short_text', 'Person responsible for technical escalations', ['entity_mapping' => $comm('technical_escalation')]),
                F::field('urgent_issues_contact', 'short_text', 'Person responsible for urgent issues', ['entity_mapping' => $comm('urgent_issues')]),
                F::field('approval_response_time', 'select', 'Expected response time for approvals', [
                    'options' => F::options(['same_day' => 'Same business day', '24h' => 'Within 24 hours', '48h' => 'Within 48 hours', 'week' => 'Within a week']),
                    'entity_mapping' => $comm('approval_response_time'),
                ]),
                F::field('communication_preferences', 'long_text', 'Additional communication preferences', ['visibility' => 'advanced', 'entity_mapping' => $comm('additional_preferences')]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function confirmation(): array
    {
        return [
            'key' => 'confirmation',
            'title' => 'Confirm and submit',
            'description' => 'Please confirm the following before you submit.',
            'settings' => ['icon' => 'check-circle'],
            'fields' => [
                F::field('confirm_accuracy', 'consent', 'I confirm the information provided is accurate to the best of my knowledge.', ['required' => true, 'export_visible' => false]),
                F::field('confirm_sender_authorization', 'consent', 'I confirm every sender listed has authorized Revcadence to use their identity for outreach.', ['required' => true, 'export_visible' => false]),
            ],
        ];
    }
}
