<?php

namespace Database\Seeders\Data;

use Database\Seeders\Data\FieldBuilder as F;

/**
 * Default "Campaign infrastructure" form: everything needed to plan and operate campaigns.
 */
final class InfrastructureTemplate
{
    private const PRIORITY = ['high' => 'High', 'medium' => 'Medium', 'low' => 'Low'];

    /**
     * @return array<string, mixed>
     */
    public static function schema(): array
    {
        return [
            'title' => 'Campaign infrastructure',
            'description' => 'Everything we need to plan, write and run your outbound campaigns. Complete sections in any order, skip optional questions, and come back any time. Your progress saves automatically.',
            'settings' => [
                'confirmation_title' => 'Your campaign infrastructure is submitted',
                'confirmation_message' => 'Thank you. Our team will review everything and reach out if we need clarification on anything specific.',
                'review_intro' => 'Review each section below. Items highlighted need attention before we can launch.',
            ],
            'sections' => [
                self::business(),
                self::services(),
                self::icp(),
                self::blocklist(),
                self::caseStudies(),
                self::valueProposition(),
                self::messaging(),
                self::replyHandling(),
                self::calendars(),
                self::qualification(),
                self::additional(),
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $extra
     * @return array<string, mixed>
     */
    private static function ref(string $key, string $label, string $group, bool $multiple, string $attribute, array $extra = []): array
    {
        return F::field($key, 'reference', $label, array_merge([
            'settings' => ['source_group' => $group, 'source_label_key' => 'name', 'multiple' => $multiple],
            'entity_mapping' => F::map($attribute),
        ], $extra));
    }

    /**
     * @return array<string, mixed>
     */
    private static function business(): array
    {
        $field = fn (string $key, string $type, string $label, array $extra = []) => F::field($key, $type, $label, array_merge([
            'entity_mapping' => F::map("company_details.business.{$key}", 'client'),
            'departments' => ['copywriting', 'account_management'],
        ], $extra));

        return [
            'key' => 'business_overview',
            'title' => 'Business overview',
            'description' => 'Help us understand your business beyond what is on your website.',
            'settings' => ['icon' => 'briefcase'],
            'fields' => [
                $field('what_company_does', 'long_text', 'What does your company do?', ['required' => true, 'placeholder' => 'Describe your company in a few sentences.']),
                $field('business_model', 'select', 'What is your primary business model?', [
                    'options' => F::options(['services' => 'Professional services / agency', 'saas' => 'Software / SaaS', 'product' => 'Physical products', 'marketplace' => 'Marketplace', 'consulting' => 'Consulting', 'other' => 'Other']),
                    'settings' => ['allow_other' => true],
                ]),
                $field('revenue_services', 'long_text', 'What are your main revenue-generating services?'),
                $field('priority_services', 'long_text', 'Which services should Revcadence prioritize?'),
                $field('average_deal_size', 'currency', 'What is your average deal size?', ['settings' => ['currency' => 'USD']]),
                $field('customer_lifetime_value', 'currency', 'What is your average customer lifetime value?', ['settings' => ['currency' => 'USD']]),
                $field('sales_cycle', 'short_text', 'What is your average sales cycle?', ['placeholder' => 'e.g. 30–60 days']),
                $field('monthly_capacity', 'number', 'How many new clients can you onboard monthly?', ['validation' => ['min' => 0]]),
                $field('acquisition_channels', 'tags', 'What are your current customer acquisition channels?', ['settings' => ['suggestions' => ['Referrals', 'Inbound / SEO', 'Paid ads', 'Events', 'Partnerships', 'Cold email', 'LinkedIn']]]),
                $field('outbound_goal', 'long_text', 'What is your primary goal with outbound outreach?', ['required' => true]),
                $field('not_on_website', 'long_text', 'What information about your business is not available on your website?', ['visibility' => 'advanced']),
                $field('recent_developments', 'long_text', 'Are there any recent business developments we should know about?', ['visibility' => 'advanced']),
                $field('new_markets', 'long_text', 'Are you expanding into new markets?', ['visibility' => 'advanced']),
                $field('valuable_opportunities', 'long_text', 'What type of business opportunities are most valuable to you?', ['visibility' => 'advanced']),
                F::field('business_documents', 'files', 'Relevant documents', [
                    'description' => 'Company overviews, pitch decks or anything else that helps us understand your business.',
                    'validation' => F::files(F::DOCUMENTS, 25, 10),
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function services(): array
    {
        $m = fn (string $attribute) => F::map($attribute);

        return [
            'key' => 'services',
            'title' => 'Services, offers and scope',
            'description' => 'Add each service you want us to promote. Clear scope and outcomes produce much better messaging.',
            'settings' => ['icon' => 'package'],
            'fields' => [
                F::field('services', 'repeatable_group', 'Services', [
                    'required' => true,
                    'validation' => ['min_items' => 1, 'max_items' => 30],
                    'settings' => ['item_label' => 'Service', 'add_label' => 'Add another service', 'duplicable' => true],
                    'entity_mapping' => ['entity' => 'services'],
                    'departments' => ['copywriting', 'reply_handling'],
                    'fields' => [
                        F::field('basic_heading', 'heading', 'Basic information'),
                        F::field('name', 'short_text', 'Service name', ['required' => true, 'entity_mapping' => $m('name')]),
                        F::field('category', 'short_text', 'Service category', ['entity_mapping' => $m('category')]),
                        F::field('description', 'long_text', 'Service description', ['required' => true, 'entity_mapping' => $m('description')]),
                        F::field('priority', 'select', 'Priority level', ['options' => F::options(self::PRIORITY), 'entity_mapping' => $m('priority')]),
                        F::field('landing_url', 'url', 'Service website or landing page', ['entity_mapping' => $m('landing_url')]),
                        F::field('target_customers', 'long_text', 'Target customers', ['entity_mapping' => $m('target_customers')]),
                        F::field('industries', 'tags', 'Relevant industries', ['entity_mapping' => $m('industries')]),
                        self::ref('icp_profiles', 'Relevant ICPs', 'icp_profiles', true, 'relations.icp_profiles'),

                        F::field('scope_heading', 'heading', 'Scope of services'),
                        F::field('included', 'long_text', 'What exactly is included?', ['entity_mapping' => $m('included')]),
                        F::field('excluded', 'long_text', 'What is not included?', ['entity_mapping' => $m('excluded')]),
                        F::field('deliverables', 'long_text', 'What deliverables are provided?', ['entity_mapping' => $m('deliverables')]),
                        F::field('delivery_timeline', 'short_text', 'What is the typical delivery timeline?', ['entity_mapping' => $m('delivery_timeline')]),
                        F::field('engagement_process', 'long_text', 'What does the client engagement process look like?', ['visibility' => 'advanced', 'entity_mapping' => $m('engagement_process')]),
                        F::field('customer_resources', 'long_text', 'What resources are required from the customer?', ['visibility' => 'advanced', 'entity_mapping' => $m('customer_resources')]),

                        F::field('commercial_heading', 'heading', 'Commercial information'),
                        F::field('starting_price', 'currency', 'Starting price', ['sensitivity' => 'confidential', 'settings' => ['currency' => 'USD'], 'entity_mapping' => $m('starting_price')]),
                        F::field('average_project_value', 'currency', 'Average project value', ['sensitivity' => 'confidential', 'settings' => ['currency' => 'USD'], 'entity_mapping' => $m('average_project_value')]),
                        F::field('pricing_model', 'select', 'Pricing model', [
                            'options' => F::options(['fixed' => 'Fixed price', 'retainer' => 'Monthly retainer', 'hourly' => 'Hourly / daily rate', 'subscription' => 'Subscription', 'performance' => 'Performance-based', 'custom' => 'Custom quote']),
                            'settings' => ['allow_other' => true],
                            'entity_mapping' => $m('pricing_model'),
                        ]),
                        F::field('minimum_budget', 'currency', 'Minimum project budget', ['settings' => ['currency' => 'USD'], 'entity_mapping' => $m('minimum_budget')]),
                        F::field('contract_length', 'short_text', 'Contract length', ['placeholder' => 'e.g. 3-month minimum', 'entity_mapping' => $m('contract_length')]),
                        F::field('engagement_type', 'radio', 'Recurring or one-time engagement', [
                            'options' => F::options(['recurring' => 'Recurring', 'one_time' => 'One-time', 'both' => 'Both']),
                            'entity_mapping' => $m('engagement_type'),
                        ]),
                        F::field('intro_offer', 'long_text', 'Available introductory offer', ['entity_mapping' => $m('offers.intro_offer')]),
                        F::field('free_consultation', 'yes_no', 'Is a free consultation available?', ['entity_mapping' => $m('offers.free_consultation')]),
                        F::field('free_trial', 'yes_no', 'Is a free trial available?', ['entity_mapping' => $m('offers.free_trial')]),
                        F::field('discount_restrictions', 'long_text', 'Discount restrictions', ['visibility' => 'advanced', 'entity_mapping' => $m('discount_restrictions')]),
                        F::field('pricing_disclosure', 'select', 'Can pricing be disclosed to prospects?', [
                            'options' => F::options(['never' => 'Never', 'range_only' => 'Only as a range', 'on_request' => 'Only if asked directly', 'allowed' => 'Yes, freely']),
                            'entity_mapping' => $m('pricing_disclosure'),
                        ]),

                        F::field('outcomes_heading', 'heading', 'Outcomes'),
                        F::field('immediate_problems', 'long_text', 'What immediate problems does the service solve?', ['entity_mapping' => $m('outcomes.immediate_problems')]),
                        F::field('short_term_outcomes', 'long_text', 'What short-term outcomes can customers expect?', ['entity_mapping' => $m('outcomes.short_term')]),
                        F::field('mid_term_outcomes', 'long_text', 'What outcomes can customers expect within 30–90 days, if applicable?', ['entity_mapping' => $m('outcomes.mid_term_30_90')]),
                        F::field('long_term_outcomes', 'long_text', 'What long-term outcomes can customers expect?', ['entity_mapping' => $m('outcomes.long_term')]),
                        F::field('business_impact', 'long_text', 'What measurable business impact does the service create?', ['entity_mapping' => $m('outcomes.business_impact')]),
                        F::field('risks_reduced', 'long_text', 'What risks or costs does the service reduce?', ['visibility' => 'advanced', 'entity_mapping' => $m('outcomes.risks_reduced')]),
                        F::field('differentiators', 'long_text', 'What makes the service different from alternatives?', ['entity_mapping' => $m('differentiators')]),
                    ],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function icp(): array
    {
        $m = fn (string $attribute) => F::map($attribute);

        return [
            'key' => 'icp',
            'title' => 'Ideal customer profiles',
            'description' => 'Describe who we should target. Create a separate profile for each distinct customer type.',
            'settings' => ['icon' => 'target'],
            'fields' => [
                F::field('icp_profiles', 'repeatable_group', 'ICP profiles', [
                    'required' => true,
                    'validation' => ['min_items' => 1, 'max_items' => 20],
                    'settings' => ['item_label' => 'ICP', 'add_label' => 'Add another ICP', 'duplicable' => true],
                    'entity_mapping' => ['entity' => 'icp_profiles'],
                    'departments' => ['lead_research', 'copywriting'],
                    'fields' => [
                        F::field('company_heading', 'heading', 'Company-level targeting'),
                        F::field('name', 'short_text', 'ICP name', ['required' => true, 'placeholder' => 'e.g. Mid-market manufacturers in the US', 'entity_mapping' => $m('name')]),
                        F::field('description', 'long_text', 'ICP description', ['entity_mapping' => $m('description')]),
                        F::field('priority', 'select', 'Priority level', ['options' => F::options(self::PRIORITY), 'entity_mapping' => $m('priority')]),
                        F::field('target_industries', 'tags', 'Target industries', ['required' => true, 'entity_mapping' => $m('industries.target')]),
                        F::field('sub_industries', 'tags', 'Target sub-industries', ['entity_mapping' => $m('industries.sub')]),
                        F::field('business_model', 'short_text', 'Business model', ['placeholder' => 'e.g. B2B, B2B2C, franchise', 'entity_mapping' => $m('business_model')]),
                        F::field('target_countries', 'country', 'Target countries', ['settings' => ['multiple' => true], 'entity_mapping' => $m('locations.country')]),
                        F::field('target_regions', 'tags', 'Target states or regions', ['entity_mapping' => $m('locations.region')]),
                        F::field('target_cities', 'tags', 'Target cities', ['visibility' => 'advanced', 'entity_mapping' => $m('locations.city')]),
                        F::field('employee_min', 'number', 'Minimum employee count', ['validation' => ['min' => 0], 'entity_mapping' => $m('employee_min')]),
                        F::field('employee_max', 'number', 'Maximum employee count', ['validation' => ['min' => 0], 'entity_mapping' => $m('employee_max')]),
                        F::field('revenue_min', 'currency', 'Minimum annual revenue', ['settings' => ['currency' => 'USD'], 'entity_mapping' => $m('revenue_min')]),
                        F::field('revenue_max', 'currency', 'Maximum annual revenue', ['settings' => ['currency' => 'USD'], 'entity_mapping' => $m('revenue_max')]),
                        F::field('company_maturity', 'select', 'Company maturity', [
                            'options' => F::options(['startup' => 'Startup', 'growth' => 'Growth stage', 'established' => 'Established', 'enterprise' => 'Enterprise']),
                            'entity_mapping' => $m('company_maturity'),
                        ]),
                        F::field('funding_stages', 'multi_select', 'Funding stage', [
                            'options' => F::options(['bootstrapped' => 'Bootstrapped', 'pre_seed' => 'Pre-seed', 'seed' => 'Seed', 'series_a' => 'Series A', 'series_b' => 'Series B', 'series_c_plus' => 'Series C+', 'private_equity' => 'Private equity backed', 'public' => 'Public']),
                            'visibility' => 'advanced',
                            'entity_mapping' => $m('funding_stages'),
                        ]),
                        F::field('ownership_types', 'multi_select', 'Company ownership type', [
                            'options' => F::options(['private' => 'Privately held', 'family' => 'Family owned', 'pe_backed' => 'PE backed', 'vc_backed' => 'VC backed', 'public' => 'Publicly traded', 'non_profit' => 'Non-profit', 'government' => 'Government']),
                            'visibility' => 'advanced',
                            'entity_mapping' => $m('ownership_types'),
                        ]),
                        F::field('minimum_budget', 'currency', 'Minimum project budget', ['settings' => ['currency' => 'USD'], 'entity_mapping' => $m('minimum_budget')]),
                        F::field('technologies', 'tags', 'Target technologies', ['visibility' => 'advanced', 'entity_mapping' => $m('technologies')]),
                        F::field('certifications', 'tags', 'Required certifications', ['visibility' => 'advanced', 'entity_mapping' => $m('certifications')]),
                        F::field('characteristics', 'long_text', 'Relevant company characteristics', ['entity_mapping' => $m('characteristics')]),
                        self::ref('services', 'Relevant services', 'services', true, 'relations.services'),

                        F::field('decision_heading', 'heading', 'Decision-maker targeting'),
                        F::field('target_job_titles', 'tags', 'Target job titles', ['required' => true, 'entity_mapping' => $m('job_titles.target')]),
                        F::field('alternative_job_titles', 'tags', 'Alternative job titles', ['entity_mapping' => $m('job_titles.alternative')]),
                        F::field('seniority_levels', 'multi_select', 'Seniority levels', [
                            'options' => F::options(['owner' => 'Owner / Founder', 'c_level' => 'C-level', 'vp' => 'VP', 'director' => 'Director', 'head' => 'Head of', 'manager' => 'Manager', 'senior' => 'Senior individual contributor']),
                            'entity_mapping' => $m('seniority_levels'),
                        ]),
                        F::field('departments', 'tags', 'Target departments', ['entity_mapping' => $m('departments')]),
                        F::field('primary_decision_makers', 'tags', 'Primary decision-makers', ['entity_mapping' => $m('job_titles.primary_decision_maker')]),
                        F::field('secondary_decision_makers', 'tags', 'Secondary decision-makers', ['visibility' => 'advanced', 'entity_mapping' => $m('job_titles.secondary_decision_maker')]),
                        F::field('buying_committee', 'tags', 'Buying committee members', ['visibility' => 'advanced', 'entity_mapping' => $m('job_titles.buying_committee')]),
                        F::field('influencers', 'tags', 'Influencers', ['visibility' => 'advanced', 'entity_mapping' => $m('job_titles.influencer')]),
                        F::field('excluded_job_titles', 'tags', 'Job titles to exclude', ['entity_mapping' => $m('job_titles.exclude')]),

                        F::field('signals_heading', 'heading', 'Buying signals'),
                        F::field('buying_signals', 'tags', 'Which buying signals indicate a good time to reach out?', [
                            'description' => 'Pick from the suggestions or type your own.',
                            'settings' => ['suggestions' => ['Recent funding', 'Hiring activity', 'Business expansion', 'New leadership', 'New product launches', 'Technology adoption', 'Website changes', 'Regulatory requirements', 'Operational challenges']],
                            'entity_mapping' => $m('buying_signals.list'),
                        ]),

                        F::field('pain_heading', 'heading', 'Pain points'),
                        F::field('problems', 'long_text', 'What problems does the ideal customer experience?', ['entity_mapping' => $m('pain_points.problems')]),
                        F::field('operational_challenges', 'long_text', 'What are their biggest operational challenges?', ['entity_mapping' => $m('pain_points.operational_challenges')]),
                        F::field('financial_challenges', 'long_text', 'What are their biggest financial challenges?', ['visibility' => 'advanced', 'entity_mapping' => $m('pain_points.financial_challenges')]),
                        F::field('triggers', 'long_text', 'What triggers the need for your service?', ['entity_mapping' => $m('pain_points.triggers')]),
                        F::field('consequences', 'long_text', 'What happens if they do not solve these problems?', ['visibility' => 'advanced', 'entity_mapping' => $m('pain_points.consequences')]),
                        F::field('motivations', 'long_text', 'What motivates them to purchase?', ['visibility' => 'advanced', 'entity_mapping' => $m('pain_points.motivations')]),

                        F::field('qualification_heading', 'heading', 'Qualification and exclusions'),
                        F::field('minimum_criteria', 'long_text', 'Minimum qualification criteria', ['entity_mapping' => $m('qualification.minimum_criteria')]),
                        F::field('mandatory_characteristics', 'long_text', 'Mandatory prospect characteristics', ['entity_mapping' => $m('qualification.mandatory_characteristics')]),
                        F::field('preferred_characteristics', 'long_text', 'Preferred characteristics', ['visibility' => 'advanced', 'entity_mapping' => $m('qualification.preferred_characteristics')]),
                        F::field('deal_breakers', 'long_text', 'Deal-breaking characteristics', ['entity_mapping' => $m('qualification.deal_breakers')]),
                        F::field('excluded_industries', 'tags', 'Industries to exclude', ['entity_mapping' => $m('industries.exclude')]),
                        F::field('excluded_countries', 'country', 'Countries to exclude', ['settings' => ['multiple' => true], 'entity_mapping' => $m('locations.exclude_country')]),
                        F::field('excluded_company_sizes', 'tags', 'Company sizes to exclude', ['entity_mapping' => $m('exclusions.company_size')]),
                        F::field('other_restrictions', 'long_text', 'Other targeting restrictions', ['visibility' => 'advanced', 'entity_mapping' => $m('exclusions.other')]),
                    ],
                ]),
                F::field('example_companies', 'repeatable_group', 'Example companies', [
                    'description' => 'Companies that represent your ideal customers. Add them manually or upload a CSV below.',
                    'validation' => ['max_items' => 200],
                    'settings' => ['item_label' => 'Company', 'add_label' => 'Add example company'],
                    'entity_mapping' => ['entity' => 'icp_example_companies'],
                    'departments' => ['lead_research'],
                    'fields' => [
                        F::field('name', 'short_text', 'Company name', ['required' => true, 'entity_mapping' => $m('name')]),
                        F::field('website', 'url', 'Company website', ['entity_mapping' => $m('website')]),
                        F::field('linkedin_url', 'url', 'LinkedIn company URL', ['entity_mapping' => $m('linkedin_url')]),
                        F::field('reason', 'long_text', 'Why is this company an ideal customer?', ['entity_mapping' => $m('reason')]),
                        self::ref('icp', 'Relevant ICP', 'icp_profiles', false, 'icp_profile_id'),
                        self::ref('service', 'Relevant service', 'services', false, 'service_id'),
                        F::field('notes', 'long_text', 'Additional notes', ['entity_mapping' => $m('notes')]),
                    ],
                ]),
                F::field('example_companies_csv', 'csv_upload', 'Upload example companies (CSV)', [
                    'description' => 'Columns: name, website, linkedin_url, reason. Rows are added to the list above for you to review.',
                    'validation' => F::files(['csv'], 5, 1),
                    'settings' => ['target_group' => 'example_companies', 'column_map' => ['name' => 'name', 'website' => 'website', 'linkedin_url' => 'linkedin_url', 'reason' => 'reason']],
                ]),
                self::intelligence('most_profitable_common', 'What do your most profitable customers have in common?'),
                self::intelligence('easiest_to_close', 'Which customers are easiest to close?'),
                self::intelligence('highest_lifetime_value', 'Which customers have the highest lifetime value?'),
                self::intelligence('shortest_sales_cycle', 'Which customers have the shortest sales cycle?'),
                self::intelligence('difficult_customers', 'Which customer types are difficult to work with?'),
                self::intelligence('competitor_customers', "Which competitors' customers would be a good fit?"),
                self::intelligence('emerging_markets', 'Are there emerging markets you want to explore?'),
                self::intelligence('genuinely_qualified', 'What makes a sales opportunity genuinely qualified?'),
                F::field('icp_documents', 'files', 'Existing ICP documentation', [
                    'visibility' => 'advanced',
                    'validation' => F::files(F::DOCUMENTS, 25, 10),
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function intelligence(string $key, string $label): array
    {
        return F::field($key, 'long_text', $label, [
            'visibility' => 'advanced',
            'entity_mapping' => F::map("company_details.icp_intelligence.{$key}", 'client'),
            'departments' => ['lead_research'],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private static function blocklist(): array
    {
        return [
            'key' => 'blocklist',
            'title' => 'Blocklist and exclusions',
            'description' => 'Companies and people we must never contact: customers, active opportunities, competitors, partners and anyone who opted out.',
            'settings' => ['icon' => 'shield'],
            'fields' => [
                F::field('blocklist_info', 'info', 'Three ways to add entries', [
                    'settings' => ['content' => 'Upload a CSV or XLSX file, paste a list (one per line, or separated by commas or tabs), or add entries one at a time. We normalize domains and emails and flag duplicates or invalid rows before anything is saved.'],
                ]),
                F::field('blocklist_manager', 'blocklist', 'Blocklist', ['departments' => ['lead_research']]),
                F::field('blocklist_confirmed', 'yes_no', 'Have you added every company and contact we should exclude?', [
                    'required' => true,
                    'description' => 'You can keep adding entries later, but we need this confirmed before launch.',
                    'departments' => ['lead_research'],
                ]),
                F::field('blocklist_notes', 'long_text', 'Anything else about exclusions we should know?', ['visibility' => 'advanced', 'departments' => ['lead_research']]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function caseStudies(): array
    {
        $m = fn (string $attribute) => F::map($attribute);
        $permission = fn (string $key, string $label) => F::field("permission_{$key}", 'yes_no', $label, ['entity_mapping' => $m("permissions.{$key}")]);

        return [
            'key' => 'case_studies',
            'title' => 'Case studies and results',
            'description' => 'Share both public and private customer results. Nothing is used externally without the permissions you set here and our internal approval.',
            'settings' => ['icon' => 'award'],
            'fields' => [
                F::field('case_studies', 'repeatable_group', 'Case studies', [
                    'validation' => ['max_items' => 50],
                    'settings' => ['item_label' => 'Case study', 'add_label' => 'Add another case study', 'duplicable' => true],
                    'entity_mapping' => ['entity' => 'case_studies'],
                    'departments' => ['copywriting', 'reply_handling'],
                    'fields' => [
                        F::field('title', 'short_text', 'Case study title', ['required' => true, 'entity_mapping' => $m('title')]),
                        F::field('customer_name', 'short_text', 'Customer company name', ['sensitivity' => 'confidential', 'entity_mapping' => $m('customer_name')]),
                        F::field('customer_website', 'url', 'Customer company website', ['entity_mapping' => $m('customer_website')]),
                        F::field('customer_linkedin_url', 'url', 'Customer LinkedIn URL', ['visibility' => 'advanced', 'entity_mapping' => $m('customer_linkedin_url')]),
                        F::field('customer_logo', 'image', 'Customer logo', ['visibility' => 'advanced', 'validation' => F::files(F::IMAGES, 5, 1), 'entity_mapping' => $m('customer_logo_file_id')]),
                        F::field('industry', 'short_text', 'Industry', ['entity_mapping' => $m('industry')]),
                        F::field('company_size', 'short_text', 'Company size', ['entity_mapping' => $m('company_size')]),
                        self::ref('services', 'Relevant service', 'services', true, 'relations.services'),
                        self::ref('icp_profiles', 'Relevant ICP', 'icp_profiles', true, 'relations.icp_profiles'),
                        F::field('initial_problem', 'long_text', 'Initial problem', ['required' => true, 'entity_mapping' => $m('initial_problem')]),
                        F::field('challenges', 'long_text', 'Customer challenges', ['entity_mapping' => $m('challenges')]),
                        F::field('solution', 'long_text', 'Solution provided', ['required' => true, 'entity_mapping' => $m('solution')]),
                        F::field('scope_of_work', 'long_text', 'Scope of work', ['visibility' => 'advanced', 'entity_mapping' => $m('scope_of_work')]),
                        F::field('implementation_process', 'long_text', 'Implementation process', ['visibility' => 'advanced', 'entity_mapping' => $m('implementation_process')]),
                        F::field('project_duration', 'short_text', 'Project duration', ['entity_mapping' => $m('project_duration')]),
                        F::field('short_term_outcomes', 'long_text', 'Short-term outcomes', ['entity_mapping' => $m('short_term_outcomes')]),
                        F::field('long_term_outcomes', 'long_text', 'Long-term outcomes', ['entity_mapping' => $m('long_term_outcomes')]),
                        F::field('quantifiable_results', 'long_text', 'Quantifiable results', ['placeholder' => 'e.g. 42% increase in qualified pipeline in 6 months', 'entity_mapping' => $m('results.quantifiable')]),
                        F::field('revenue_impact', 'short_text', 'Revenue impact', ['sensitivity' => 'confidential', 'entity_mapping' => $m('results.revenue')]),
                        F::field('cost_savings', 'short_text', 'Cost savings', ['visibility' => 'advanced', 'entity_mapping' => $m('results.cost_savings')]),
                        F::field('time_savings', 'short_text', 'Time savings', ['visibility' => 'advanced', 'entity_mapping' => $m('results.time_savings')]),
                        F::field('roi', 'short_text', 'ROI', ['visibility' => 'advanced', 'entity_mapping' => $m('results.roi')]),
                        F::field('testimonial', 'long_text', 'Customer testimonial', ['entity_mapping' => $m('testimonial')]),
                        F::field('public_url', 'url', 'Public case study URL', ['entity_mapping' => $m('public_url')]),
                        F::field('supporting_documents', 'files', 'Supporting documents', ['visibility' => 'advanced', 'validation' => F::files(F::DOCUMENTS, 25, 10)]),
                        F::field('supporting_screenshots', 'files', 'Supporting screenshots', ['visibility' => 'advanced', 'validation' => F::files(F::IMAGES, 10, 10)]),
                        F::field('additional_evidence', 'long_text', 'Additional evidence', ['visibility' => 'advanced', 'entity_mapping' => $m('additional_evidence')]),
                        F::field('internal_notes', 'long_text', 'Notes for the Revcadence team (internal only)', ['visibility' => 'advanced', 'sensitivity' => 'confidential', 'entity_mapping' => $m('internal_notes')]),
                        F::field('permissions_heading', 'heading', 'Usage permissions'),
                        $permission('use_customer_name', 'Can we use the customer name in outreach?'),
                        $permission('use_customer_logo', 'Can we use the customer logo?'),
                        $permission('mention_results', 'Can we mention specific results?'),
                        $permission('share_documents', 'Can we share supporting documents?'),
                        $permission('share_testimonial', 'Can we share the testimonial?'),
                        $permission('share_with_prospects', 'Can we share the case study with interested prospects?'),
                        $permission('use_anonymized', 'Can we use anonymized information?'),
                        F::field('visibility', 'select', 'Visibility level', [
                            'required' => true,
                            'options' => F::options([
                                'public_approved' => 'Public and approved',
                                'private_approved' => 'Private but approved for outreach',
                                'anonymous_only' => 'Anonymous use only',
                                'internal_only' => 'Internal reference only',
                                'pending_approval' => 'Pending approval',
                            ]),
                            'entity_mapping' => $m('visibility'),
                        ]),
                    ],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function valueProposition(): array
    {
        $m = fn (string $attribute) => F::map($attribute);
        $answer = fn (string $key, string $label, array $extra = []) => F::field($key, 'long_text', $label, array_merge(['entity_mapping' => $m("answers.{$key}")], $extra));

        return [
            'key' => 'value_proposition',
            'title' => 'Value proposition and positioning',
            'description' => 'Why customers choose you. Add separate profiles if your positioning differs by service or ICP.',
            'settings' => ['icon' => 'sparkles'],
            'fields' => [
                F::field('value_propositions', 'repeatable_group', 'Value proposition profiles', [
                    'required' => true,
                    'validation' => ['min_items' => 1, 'max_items' => 20],
                    'settings' => ['item_label' => 'Value proposition', 'add_label' => 'Add another profile'],
                    'entity_mapping' => ['entity' => 'value_propositions'],
                    'departments' => ['copywriting'],
                    'fields' => [
                        F::field('name', 'short_text', 'Profile name', ['placeholder' => 'e.g. Default, Enterprise, Healthcare', 'entity_mapping' => $m('name')]),
                        self::ref('service', 'Relevant service', 'services', false, 'service_id'),
                        self::ref('icp', 'Relevant ICP', 'icp_profiles', false, 'icp_profile_id'),
                        F::field('primary_value_proposition', 'long_text', 'What is your primary value proposition?', ['required' => true, 'entity_mapping' => $m('primary_value_proposition')]),
                        F::field('one_sentence_offer', 'short_text', 'How would you describe your offer in one sentence?', ['entity_mapping' => $m('one_sentence_offer')]),
                        $answer('why_choose', 'Why do customers choose your company?'),
                        $answer('differentiation', 'What makes your company different?'),
                        $answer('better_than_alternatives', 'What makes your services better than alternatives?'),
                        $answer('competitors', 'Who are your main competitors?'),
                        $answer('competitive_advantages', 'What advantages do you have over competitors?'),
                        $answer('problems_solved', 'What customer problems do you solve?'),
                        $answer('business_impact', 'What business impact do you create?'),
                        $answer('risks_eliminated', 'What risks do you eliminate?', ['visibility' => 'advanced']),
                        $answer('frustrations_eliminated', 'What customer frustrations do you eliminate?', ['visibility' => 'advanced']),
                        $answer('short_term_results', 'What short-term results do you deliver?'),
                        $answer('long_term_results', 'What long-term results do you deliver?'),
                        $answer('guarantees', 'What guarantees do you offer?'),
                        $answer('misconceptions', 'What are common misconceptions about your company?', ['visibility' => 'advanced']),
                    ],
                ]),
                F::field('claims', 'repeatable_group', 'Claims we may or may not make', [
                    'description' => 'List the claims we are authorized to make and the ones we should never make.',
                    'validation' => ['max_items' => 100],
                    'settings' => ['item_label' => 'Claim', 'add_label' => 'Add a claim'],
                    'entity_mapping' => ['entity' => 'approved_claims'],
                    'departments' => ['copywriting', 'reply_handling'],
                    'fields' => [
                        F::field('claim', 'long_text', 'Claim', ['required' => true, 'entity_mapping' => $m('claim')]),
                        F::field('type', 'radio', 'Can we make this claim?', [
                            'required' => true,
                            'options' => F::options(['approved' => 'Yes, we are authorized to make it', 'prohibited' => 'No, never make this claim']),
                            'entity_mapping' => $m('type'),
                        ]),
                        F::field('context', 'long_text', 'Context or evidence', ['entity_mapping' => $m('context')]),
                    ],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function messaging(): array
    {
        $profile = fn (string $attribute) => F::map($attribute, 'messaging_profile');
        $guideline = fn (string $key, string $label, array $extra = []) => F::field($key, 'long_text', $label, array_merge([
            'entity_mapping' => $profile("guidelines.{$key}"), 'departments' => ['copywriting'],
        ], $extra));
        $permission = fn (string $key, string $label) => F::field($key, 'select', $label, [
            'options' => F::options(F::YES_NO_PERMISSION),
            'entity_mapping' => $profile("permissions.{$key}"),
            'departments' => ['copywriting', 'reply_handling'],
        ]);
        $upload = fn (string $key, string $label) => F::field($key, 'files', $label, ['validation' => F::files(F::DOCUMENTS, 25, 10), 'departments' => ['copywriting']]);

        return [
            'key' => 'messaging',
            'title' => 'Messaging and outreach preferences',
            'description' => 'Your voice, your rules and what has worked before.',
            'settings' => ['icon' => 'pen-tool'],
            'fields' => [
                F::field('tone', 'select', 'Preferred communication tone', [
                    'options' => F::options(['professional' => 'Professional', 'friendly' => 'Friendly and conversational', 'direct' => 'Direct and concise', 'consultative' => 'Consultative', 'casual' => 'Casual']),
                    'settings' => ['allow_other' => true],
                    'entity_mapping' => $profile('tone'),
                    'departments' => ['copywriting'],
                ]),
                F::field('brand_voice', 'short_text', 'Preferred brand voice', ['entity_mapping' => $profile('brand_voice'), 'departments' => ['copywriting']]),
                F::field('writing_style', 'short_text', 'Preferred writing style', ['entity_mapping' => $profile('writing_style'), 'departments' => ['copywriting']]),
                F::field('preferred_cta', 'short_text', 'Preferred call to action', ['placeholder' => 'e.g. a 15-minute intro call', 'entity_mapping' => $profile('preferred_cta'), 'departments' => ['copywriting']]),
                $guideline('words_to_avoid', 'Words or phrases to avoid'),
                $guideline('approved_terminology', 'Approved terminology'),
                $guideline('restricted_terminology', 'Restricted terminology'),
                $guideline('legal_restrictions', 'Legal restrictions'),
                $guideline('industry_restrictions', 'Industry-specific restrictions', ['visibility' => 'advanced']),
                $permission('can_mention_pricing', 'Can pricing be mentioned?'),
                $permission('can_mention_customer_names', 'Can customer names be mentioned?'),
                $permission('can_mention_competitors', 'Can competitors be mentioned?'),
                $permission('can_offer_free_consultations', 'Can free consultations be offered?'),
                $permission('can_mention_special_offers', 'Can special offers be mentioned?'),
                $permission('can_mention_guarantees', 'Can guarantees be mentioned?'),
                $guideline('previous_successful_messaging', 'Previous successful messaging'),
                $guideline('previous_unsuccessful_messaging', 'Previous unsuccessful messaging'),
                $guideline('existing_sequences', 'Existing cold email sequences', ['visibility' => 'advanced']),
                $guideline('sales_scripts', 'Existing sales scripts', ['visibility' => 'advanced']),
                $guideline('approved_signatures', 'Approved email signatures', ['visibility' => 'advanced']),
                $guideline('additional_instructions', 'Additional messaging instructions'),
                $upload('brand_guidelines', 'Brand guidelines'),
                $upload('sales_decks', 'Sales decks and pitch documents'),
                $upload('marketing_materials', 'Brochures and marketing materials'),
                $upload('previous_campaigns', 'Previous email campaigns'),
                $upload('product_documentation', 'Product documentation'),
                F::field('messaging_restrictions', 'repeatable_group', 'Advanced messaging restrictions', [
                    'visibility' => 'advanced',
                    'validation' => ['max_items' => 100],
                    'settings' => ['item_label' => 'Restriction', 'add_label' => 'Add a restriction'],
                    'entity_mapping' => ['entity' => 'messaging_restrictions'],
                    'departments' => ['copywriting'],
                    'fields' => [
                        F::field('type', 'select', 'Type', [
                            'required' => true,
                            'options' => F::options(['avoid_word' => 'Word or phrase to avoid', 'restricted_term' => 'Restricted terminology', 'legal' => 'Legal restriction', 'industry' => 'Industry restriction', 'other' => 'Other']),
                            'entity_mapping' => F::map('type'),
                        ]),
                        F::field('value', 'short_text', 'Restriction', ['required' => true, 'entity_mapping' => F::map('value')]),
                        F::field('notes', 'long_text', 'Notes', ['entity_mapping' => F::map('notes')]),
                    ],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function replyHandling(): array
    {
        $setting = fn (string $key) => F::map("settings.{$key}", 'reply_handling_settings');
        $permission = fn (string $key, string $label) => F::field($key, 'select', $label, [
            'options' => F::options(F::YES_NO_PERMISSION),
            'entity_mapping' => $setting($key),
            'departments' => ['reply_handling'],
        ]);
        $m = fn (string $attribute) => F::map($attribute);

        return [
            'key' => 'reply_handling',
            'title' => 'Reply handling playbook',
            'description' => 'How we should respond when prospects reply, so we can act quickly using only approved information.',
            'settings' => ['icon' => 'inbox'],
            'fields' => [
                F::field('reply_handler', 'radio', 'Who should handle incoming replies?', [
                    'required' => true,
                    'options' => F::options(['revcadence' => 'Revcadence handles replies', 'client' => 'Our team handles replies', 'shared' => 'Shared: Revcadence qualifies, we take over']),
                    'entity_mapping' => $setting('handler'),
                    'departments' => ['reply_handling'],
                ]),
                F::field('authorized_to_respond', 'yes_no', 'Is Revcadence authorized to respond on your behalf?', [
                    'required' => true,
                    'entity_mapping' => $setting('authorized_to_respond'),
                    'departments' => ['reply_handling'],
                ]),
                F::field('reply_tone', 'short_text', 'What communication tone should we use?', ['entity_mapping' => $setting('tone'), 'departments' => ['reply_handling']]),
                F::field('response_time', 'select', 'How quickly should interested prospects receive responses?', [
                    'options' => F::options(['1h' => 'Within 1 hour', '4h' => 'Within 4 hours', 'same_day' => 'Same business day', '24h' => 'Within 24 hours']),
                    'entity_mapping' => $setting('response_time'),
                    'departments' => ['reply_handling'],
                ]),
                $permission('can_propose_times', 'Can Revcadence propose meeting times directly?'),
                $permission('can_share_booking_links', 'Can Revcadence share booking links?'),
                $permission('can_discuss_pricing', 'Can Revcadence discuss pricing?'),
                $permission('can_share_case_studies', 'Can Revcadence share case studies?'),
                $permission('can_send_decks', 'Can Revcadence send sales decks?'),
                $permission('can_provide_technical_info', 'Can Revcadence provide technical information?'),
                $permission('can_offer_discounts', 'Can Revcadence offer discounts?'),
                F::field('escalation_contacts', 'repeatable_group', 'Escalation contacts', [
                    'description' => 'Who handles technical, commercial and urgent questions?',
                    'validation' => ['max_items' => 20],
                    'settings' => ['item_label' => 'Escalation contact', 'add_label' => 'Add escalation contact'],
                    'entity_mapping' => ['entity' => 'escalation_contacts'],
                    'departments' => ['reply_handling'],
                    'fields' => [
                        F::field('type', 'select', 'Handles', [
                            'required' => true,
                            'options' => F::options(['technical' => 'Technical escalations', 'commercial' => 'Commercial escalations', 'urgent' => 'Urgent questions', 'reply_handler' => 'General reply handling']),
                            'entity_mapping' => $m('type'),
                        ]),
                        F::field('name', 'short_text', 'Name', ['required' => true, 'entity_mapping' => $m('name')]),
                        F::field('email', 'email', 'Email', ['entity_mapping' => $m('email')]),
                        F::field('phone', 'phone', 'Phone', ['entity_mapping' => $m('phone')]),
                        F::field('notes', 'short_text', 'Notes', ['entity_mapping' => $m('notes')]),
                    ],
                ]),
                F::field('reply_scenarios', 'scenario_set', 'What-if scenarios', [
                    'description' => 'Tell us how to handle common replies. Essential scenarios are shown first; open "Show more scenarios" for less common ones, or add your own.',
                    'settings' => ['source' => 'reply', 'add_label' => 'Add a custom scenario'],
                    'entity_mapping' => ['entity' => 'client_reply_scenarios'],
                    'departments' => ['reply_handling'],
                ]),
                F::field('faqs', 'repeatable_group', 'Frequently asked questions', [
                    'description' => 'Questions prospects often ask, with the answer we are allowed to give.',
                    'validation' => ['max_items' => 100],
                    'settings' => ['item_label' => 'FAQ', 'add_label' => 'Add a question'],
                    'entity_mapping' => ['entity' => 'client_faqs'],
                    'departments' => ['reply_handling'],
                    'fields' => [
                        F::field('question', 'short_text', 'Question', ['required' => true, 'entity_mapping' => $m('question')]),
                        F::field('answer', 'long_text', 'Approved answer', ['required' => true, 'entity_mapping' => $m('answer')]),
                        F::field('category', 'short_text', 'Category', ['placeholder' => 'e.g. Pricing, Process, Technical', 'entity_mapping' => $m('category')]),
                        self::ref('service', 'Relevant service', 'services', false, 'service_id'),
                        self::ref('icp', 'Relevant ICP', 'icp_profiles', false, 'icp_profile_id'),
                        F::field('visibility', 'radio', 'Visibility', [
                            'options' => F::options(['external' => 'Can be shared with prospects', 'internal' => 'Internal guidance only']),
                            'entity_mapping' => $m('visibility'),
                        ]),
                        F::field('supporting_documents', 'files', 'Supporting documents', ['visibility' => 'advanced', 'validation' => F::files(F::DOCUMENTS, 25, 5)]),
                        F::field('notes', 'long_text', 'Additional notes', ['visibility' => 'advanced', 'entity_mapping' => $m('notes')]),
                    ],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function calendars(): array
    {
        $m = fn (string $attribute) => F::map($attribute);
        $detail = fn (string $key, string $type, string $label, array $extra = []) => F::field($key, $type, $label, array_merge(['entity_mapping' => $m("details.{$key}")], $extra));

        return [
            'key' => 'calendars',
            'title' => 'Calendar and booking',
            'description' => 'Connect the calendars we should book meetings into, or share booking links.',
            'settings' => ['icon' => 'calendar'],
            'fields' => [
                F::field('calendar_info', 'info', 'Secure connections', [
                    'settings' => ['content' => 'Calendar accounts are connected through each provider\'s secure authorization flow. Never paste passwords or tokens into ordinary form fields.'],
                ]),
                F::field('calendar_connections', 'integration', 'Calendar accounts', [
                    'settings' => ['providers' => ['calendly', 'google', 'microsoft', 'manual']],
                    'departments' => ['reply_handling'],
                ]),
                F::field('meeting_hosts', 'repeatable_group', 'Meeting hosts', [
                    'validation' => ['max_items' => 20],
                    'settings' => ['item_label' => 'Host', 'add_label' => 'Add a meeting host'],
                    'entity_mapping' => ['entity' => 'meeting_hosts'],
                    'departments' => ['reply_handling'],
                    'fields' => [
                        F::field('name', 'short_text', 'Host name', ['required' => true, 'entity_mapping' => $m('name')]),
                        F::field('email', 'email', 'Host email', ['entity_mapping' => $m('email')]),
                        F::field('job_title', 'short_text', 'Job title', ['entity_mapping' => $m('job_title')]),
                    ],
                ]),
                F::field('meeting_preferences', 'repeatable_group', 'Meeting booking preferences', [
                    'description' => 'Add one set of preferences per host, or a single set for everyone.',
                    'validation' => ['max_items' => 20],
                    'settings' => ['item_label' => 'Booking preferences', 'add_label' => 'Add preferences for another host'],
                    'entity_mapping' => ['entity' => 'meeting_preferences'],
                    'departments' => ['reply_handling'],
                    'fields' => [
                        F::field('host_name', 'short_text', 'Meeting host name', ['entity_mapping' => $m('host_name')]),
                        F::field('host_email', 'email', 'Meeting host email', ['entity_mapping' => $m('host_email')]),
                        F::field('duration_minutes', 'select', 'Meeting duration', [
                            'options' => F::options(['15' => '15 minutes', '20' => '20 minutes', '30' => '30 minutes', '45' => '45 minutes', '60' => '60 minutes']),
                            'entity_mapping' => $m('duration_minutes'),
                        ]),
                        F::field('platform', 'select', 'Meeting platform', [
                            'options' => F::options(['google_meet' => 'Google Meet', 'zoom' => 'Zoom', 'teams' => 'Microsoft Teams', 'phone' => 'Phone call', 'in_person' => 'In person']),
                            'settings' => ['allow_other' => true],
                            'entity_mapping' => $m('platform'),
                        ]),
                        F::field('timezone', 'timezone', 'Meeting time zone', ['entity_mapping' => $m('timezone')]),
                        F::field('available_days', 'checkboxes', 'Available meeting days', [
                            'options' => F::options(['mon' => 'Monday', 'tue' => 'Tuesday', 'wed' => 'Wednesday', 'thu' => 'Thursday', 'fri' => 'Friday', 'sat' => 'Saturday', 'sun' => 'Sunday']),
                            'entity_mapping' => $m('available_days'),
                        ]),
                        F::field('preferred_hours', 'short_text', 'Preferred meeting hours', ['placeholder' => 'e.g. 10:00–16:00', 'entity_mapping' => $m('preferred_hours')]),
                        F::field('minimum_notice_hours', 'number', 'Minimum booking notice (hours)', ['validation' => ['min' => 0], 'entity_mapping' => $m('minimum_notice_hours')]),
                        F::field('max_per_day', 'number', 'Maximum meetings per day', ['validation' => ['min' => 0], 'entity_mapping' => $m('max_per_day')]),
                        F::field('max_per_week', 'number', 'Maximum meetings per week', ['validation' => ['min' => 0], 'entity_mapping' => $m('max_per_week')]),
                        F::field('buffer_minutes', 'number', 'Buffer time between meetings (minutes)', ['visibility' => 'advanced', 'validation' => ['min' => 0], 'entity_mapping' => $m('buffer_minutes')]),
                        F::field('allow_same_day', 'yes_no', 'Allow same-day bookings?', ['entity_mapping' => $m('allow_same_day')]),
                        F::field('allow_weekends', 'yes_no', 'Allow weekend bookings?', ['entity_mapping' => $m('allow_weekends')]),
                        $detail('additional_attendees', 'tags', 'Additional attendees', ['visibility' => 'advanced']),
                        $detail('backup_host', 'short_text', 'Backup host', ['visibility' => 'advanced']),
                        $detail('backup_link', 'url', 'Backup booking link', ['visibility' => 'advanced']),
                        $detail('required_info', 'long_text', 'Information required before the meeting'),
                        $detail('title_format', 'short_text', 'Meeting title format', ['visibility' => 'advanced', 'placeholder' => 'e.g. {Company} <> {Prospect company} intro']),
                        $detail('invite_description', 'long_text', 'Calendar invitation description', ['visibility' => 'advanced']),
                        $detail('confirmation_preferences', 'long_text', 'Meeting confirmation preferences', ['visibility' => 'advanced']),
                        $detail('reminder_preferences', 'long_text', 'Reminder preferences', ['visibility' => 'advanced']),
                    ],
                ]),
                F::field('routing_instructions', 'long_text', 'Calendar routing instructions', [
                    'description' => 'For example: route healthcare prospects to Calendar A, enterprise prospects to the CEO, European prospects to our regional rep, and use the backup host when the primary host is unavailable.',
                    'departments' => ['reply_handling'],
                ]),
                F::field('meeting_scenarios', 'scenario_set', 'Meeting what-if scenarios', [
                    'settings' => ['source' => 'meeting', 'add_label' => 'Add a custom scenario'],
                    'entity_mapping' => ['entity' => 'meeting_scenarios'],
                    'departments' => ['reply_handling'],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function qualification(): array
    {
        $m = fn (string $attribute) => F::map($attribute);
        $detail = fn (string $key, string $label, array $extra = []) => F::field($key, 'long_text', $label, array_merge(['entity_mapping' => $m("details.{$key}")], $extra));

        return [
            'key' => 'qualification',
            'title' => 'Qualified meeting criteria',
            'description' => 'What makes a meeting worth your time. Add separate rules if criteria differ by service or ICP.',
            'settings' => ['icon' => 'check-square'],
            'fields' => [
                F::field('qualification_rules', 'repeatable_group', 'Qualification rules', [
                    'required' => true,
                    'validation' => ['min_items' => 1, 'max_items' => 20],
                    'settings' => ['item_label' => 'Qualification rule', 'add_label' => 'Add rules for a specific service or ICP'],
                    'entity_mapping' => ['entity' => 'meeting_qualification_rules'],
                    'departments' => ['lead_research', 'reply_handling'],
                    'fields' => [
                        F::field('name', 'short_text', 'Rule name', ['placeholder' => 'e.g. Default', 'entity_mapping' => $m('name')]),
                        self::ref('service', 'Applies to service', 'services', false, 'service_id'),
                        self::ref('icp', 'Applies to ICP', 'icp_profiles', false, 'icp_profile_id'),
                        F::field('qualified_definition', 'long_text', 'What defines a qualified appointment?', ['required' => true, 'entity_mapping' => $m('qualified_definition')]),
                        F::field('minimum_company_size', 'short_text', 'What is the minimum acceptable company size?', ['entity_mapping' => $m('minimum_company_size')]),
                        F::field('minimum_budget', 'currency', 'Is there a minimum required budget?', ['settings' => ['currency' => 'USD'], 'entity_mapping' => $m('minimum_budget')]),
                        F::field('requires_purchasing_authority', 'yes_no', 'Must the prospect have purchasing authority?', ['entity_mapping' => $m('requires_purchasing_authority')]),
                        F::field('requires_immediate_need', 'yes_no', 'Must the prospect have an immediate requirement?', ['entity_mapping' => $m('requires_immediate_need')]),
                        F::field('exploratory_acceptable', 'yes_no', 'Are exploratory meetings acceptable?', ['entity_mapping' => $m('exploratory_acceptable')]),
                        F::field('influencers_acceptable', 'yes_no', 'Are meetings with influencers acceptable?', ['entity_mapping' => $m('influencers_acceptable')]),
                        F::field('non_decision_makers_acceptable', 'yes_no', 'Are meetings with non-decision-makers acceptable?', ['entity_mapping' => $m('non_decision_makers_acceptable')]),
                        $detail('required_info', 'What information must Revcadence collect before booking?'),
                        $detail('pre_booking_questions', 'Which questions should Revcadence ask before booking?'),
                        $detail('disqualifiers', 'What disqualifies a prospect?'),
                        $detail('post_meeting_process', 'What is the expected sales process after the meeting?', ['visibility' => 'advanced']),
                        $detail('handoff_notes', 'What information should be included in meeting handoff notes?', ['visibility' => 'advanced']),
                        $detail('expectations', 'What are your expectations from Revcadence?', ['visibility' => 'advanced']),
                    ],
                ]),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function additional(): array
    {
        $client = fn (string $key) => F::map("company_details.additional.{$key}", 'client');

        return [
            'key' => 'additional',
            'title' => 'Additional information',
            'description' => 'Anything we have not asked yet.',
            'settings' => ['icon' => 'plus-circle', 'optional' => true],
            'fields' => [
                F::field('additional_notes', 'long_text', 'Additional notes', ['entity_mapping' => $client('notes')]),
                F::field('special_instructions', 'long_text', 'Special instructions', ['entity_mapping' => $client('special_instructions')]),
                F::field('other_information', 'long_text', 'Information not covered in previous sections', ['entity_mapping' => $client('other_information')]),
                F::field('additional_documents', 'files', 'Additional document uploads', ['validation' => F::files(F::DOCUMENTS, 25, 20)]),
                F::field('resource_links', 'tags', 'Relevant external resource links', ['placeholder' => 'Paste a URL and press Enter', 'entity_mapping' => $client('resource_links')]),
                F::field('approved_internal_resources', 'long_text', 'Internal resources approved for Revcadence access', ['visibility' => 'advanced', 'sensitivity' => 'confidential', 'entity_mapping' => $client('approved_internal_resources')]),
            ],
        ];
    }
}
