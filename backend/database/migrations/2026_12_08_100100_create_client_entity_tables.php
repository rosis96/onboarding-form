<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Columns shared by every structured record that can be projected from a dynamic form.
     */
    private function sourceColumns(Blueprint $table): void
    {
        $table->string('source', 20)->default('admin');
        $table->string('source_item_uid', 26)->nullable();
        $table->json('overridden_fields')->nullable();
        $table->unsignedInteger('position')->default(0);
        $table->timestamps();
        $table->softDeletes();
        $table->index(['client_id', 'source_item_uid']);
    }

    private function approvalColumns(Blueprint $table): void
    {
        $table->string('approval_status', 20)->default('pending')->index();
        $table->foreignUlid('approved_by')->nullable()->constrained('users')->nullOnDelete();
        $table->timestamp('approved_at')->nullable();
    }

    private function clientColumn(Blueprint $table): void
    {
        $table->ulid('id')->primary();
        $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
    }

    public function up(): void
    {
        // ---------------------------------------------------------------
        // Sender infrastructure
        // ---------------------------------------------------------------
        Schema::create('sender_profiles', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('first_name');
            $table->string('last_name')->nullable();
            $table->string('display_name')->nullable();
            $table->string('job_title')->nullable();
            $table->string('email')->nullable();
            $table->string('linkedin_url')->nullable();
            $table->foreignUlid('photo_file_id')->nullable()->constrained('uploaded_files')->nullOnDelete();
            $table->string('phone', 50)->nullable();
            $table->text('email_signature')->nullable();
            $table->text('bio')->nullable();
            $table->string('brand')->nullable();
            $table->json('services_represented')->nullable();
            $table->boolean('attends_meetings')->default(false);
            $table->boolean('name_usage_allowed')->default(false);
            $table->boolean('photo_usage_allowed')->default(false);
            $table->text('restrictions')->nullable();
            $table->string('status', 20)->default('pending')->index();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('sender_authorizations', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('sender_profile_id')->constrained('sender_profiles')->cascadeOnDelete();
            $table->string('authorized_by_name');
            $table->string('authorized_by_email')->nullable();
            $table->text('statement');
            $table->string('source', 20);
            $table->string('ip_address', 45)->nullable();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('client_domains', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('domain');
            $table->string('type', 20)->default('secondary');
            $table->text('notes')->nullable();
            $table->string('status', 20)->default('pending');
            $this->sourceColumns($table);
            $table->index(['client_id', 'domain']);
        });

        Schema::create('email_infrastructure', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('email_provider', 40)->nullable();
            $table->string('email_provider_other')->nullable();
            $table->text('existing_infrastructure')->nullable();
            $table->string('sending_platform')->nullable();
            $table->string('crm')->nullable();
            $table->boolean('previously_ran_cold_outreach')->nullable();
            $table->boolean('campaigns_currently_running')->nullable();
            $table->text('previous_deliverability_issues')->nullable();
            $table->text('domain_restrictions')->nullable();
            $table->text('sending_restrictions')->nullable();
            $table->text('previous_tools')->nullable();
            $table->text('what_worked')->nullable();
            $table->text('what_did_not_work')->nullable();
            $table->boolean('has_existing_lead_lists')->nullable();
            $table->boolean('has_existing_suppression_lists')->nullable();
            $table->text('excluded_domains_or_inboxes')->nullable();
            $table->text('notes')->nullable();
            $table->string('readiness_status', 20)->default('pending');
            $table->text('internal_readiness_notes')->nullable();
            $table->string('source', 20)->default('admin');
            $table->json('overridden_fields')->nullable();
            $table->timestamps();
            $table->unique('client_id');
        });

        // ---------------------------------------------------------------
        // Services & offers
        // ---------------------------------------------------------------
        Schema::create('services', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('name');
            $table->string('category')->nullable();
            $table->text('description')->nullable();
            $table->string('priority', 20)->nullable();
            $table->string('landing_url')->nullable();
            $table->text('target_customers')->nullable();
            $table->json('industries')->nullable();
            $table->text('included')->nullable();
            $table->text('excluded')->nullable();
            $table->text('deliverables')->nullable();
            $table->string('delivery_timeline')->nullable();
            $table->text('engagement_process')->nullable();
            $table->text('customer_resources')->nullable();
            $table->string('currency', 3)->default('USD');
            $table->decimal('starting_price', 14, 2)->nullable();
            $table->decimal('average_project_value', 14, 2)->nullable();
            $table->decimal('minimum_budget', 14, 2)->nullable();
            $table->string('pricing_model')->nullable();
            $table->string('contract_length')->nullable();
            $table->string('engagement_type', 20)->nullable();
            $table->string('pricing_disclosure', 30)->nullable();
            $table->text('discount_restrictions')->nullable();
            $table->text('differentiators')->nullable();
            $table->string('status', 20)->default('active');
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('service_outcomes', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('service_id')->constrained('services')->cascadeOnDelete();
            $table->string('horizon', 30);
            $table->text('description');
            $table->timestamps();
            $table->index(['service_id', 'horizon']);
        });

        Schema::create('service_offers', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('service_id')->constrained('services')->cascadeOnDelete();
            $table->string('type', 30);
            $table->text('description')->nullable();
            $table->text('conditions')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['service_id', 'type']);
        });

        // ---------------------------------------------------------------
        // Ideal customer profiles
        // ---------------------------------------------------------------
        Schema::create('icp_profiles', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('priority', 20)->nullable();
            $table->string('business_model')->nullable();
            $table->unsignedInteger('employee_min')->nullable();
            $table->unsignedInteger('employee_max')->nullable();
            $table->string('currency', 3)->default('USD');
            $table->decimal('revenue_min', 16, 2)->nullable();
            $table->decimal('revenue_max', 16, 2)->nullable();
            $table->decimal('minimum_budget', 14, 2)->nullable();
            $table->string('company_maturity')->nullable();
            $table->json('funding_stages')->nullable();
            $table->json('ownership_types')->nullable();
            $table->json('technologies')->nullable();
            $table->json('certifications')->nullable();
            $table->text('characteristics')->nullable();
            $table->json('seniority_levels')->nullable();
            $table->json('departments')->nullable();
            $table->json('pain_points')->nullable();
            $table->json('qualification')->nullable();
            $table->json('intelligence')->nullable();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('icp_industries', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('icp_profile_id')->constrained('icp_profiles')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('name');
            $table->string('type', 20)->default('target');
            $table->index(['client_id', 'name']);
        });

        Schema::create('icp_locations', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('icp_profile_id')->constrained('icp_profiles')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('type', 20);
            $table->string('value');
            $table->boolean('is_included')->default(true);
        });

        Schema::create('icp_job_titles', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('icp_profile_id')->constrained('icp_profiles')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('title');
            $table->string('category', 30)->default('target');
            $table->index(['icp_profile_id', 'category']);
        });

        Schema::create('icp_buying_signals', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('icp_profile_id')->constrained('icp_profiles')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('signal');
            $table->text('details')->nullable();
        });

        Schema::create('icp_exclusions', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('icp_profile_id')->constrained('icp_profiles')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('type', 30);
            $table->string('value', 500);
        });

        Schema::create('icp_example_companies', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('icp_profile_id')->nullable()->constrained('icp_profiles')->cascadeOnDelete();
            $table->ulid('service_id')->nullable();
            $table->string('name');
            $table->string('website')->nullable();
            $table->string('linkedin_url')->nullable();
            $table->text('reason')->nullable();
            $table->text('notes')->nullable();
            $this->sourceColumns($table);
        });

        Schema::create('service_icp_relationships', function (Blueprint $table) {
            $table->foreignUlid('service_id')->constrained('services')->cascadeOnDelete();
            $table->foreignUlid('icp_profile_id')->constrained('icp_profiles')->cascadeOnDelete();
            $table->primary(['service_id', 'icp_profile_id']);
        });

        // ---------------------------------------------------------------
        // Blocklists & suppression
        // ---------------------------------------------------------------
        Schema::create('blocklist_imports', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('method', 20);
            $table->foreignUlid('uploaded_file_id')->nullable()->constrained('uploaded_files')->nullOnDelete();
            $table->string('original_filename')->nullable();
            $table->string('status', 20)->default('preview')->index();
            $table->json('headers')->nullable();
            $table->json('column_mapping')->nullable();
            $table->string('default_category', 40)->nullable();
            $table->boolean('preserve_subdomains')->default(false);
            $table->unsignedInteger('total_rows')->default(0);
            $table->unsignedInteger('valid_rows')->default(0);
            $table->unsignedInteger('invalid_rows')->default(0);
            $table->unsignedInteger('duplicate_rows')->default(0);
            $table->unsignedInteger('imported_rows')->default(0);
            $table->string('created_by_type', 20);
            $table->string('created_by_id', 26)->nullable();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('blocklist_import_rows', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('blocklist_import_id')->constrained('blocklist_imports')->cascadeOnDelete();
            $table->unsignedInteger('row_number');
            $table->json('raw')->nullable();
            $table->string('entry_type', 30)->nullable();
            $table->string('original_value', 1000)->nullable();
            $table->string('normalized_value', 500)->nullable();
            $table->string('category', 40)->nullable();
            $table->string('status', 30)->index();
            $table->string('error')->nullable();
            $table->index(['blocklist_import_id', 'status']);
        });

        Schema::create('blocklist_entries', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('entry_type', 30);
            $table->string('original_value', 1000);
            $table->string('normalized_value', 500);
            $table->string('category', 40)->default('other');
            $table->text('notes')->nullable();
            $table->string('source', 20)->default('manual');
            $table->boolean('is_protected')->default(false);
            $table->foreignUlid('blocklist_import_id')->nullable()->constrained('blocklist_imports')->nullOnDelete();
            $table->string('added_by_type', 20);
            $table->string('added_by_id', 26)->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['client_id', 'entry_type', 'normalized_value'], 'blocklist_unique_entry');
            $table->index('normalized_value');
            $table->index(['client_id', 'category']);
        });

        Schema::create('global_suppression_entries', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('entry_type', 30);
            $table->string('original_value', 1000);
            $table->string('normalized_value', 500);
            $table->string('reason', 40)->default('opt_out');
            $table->text('notes')->nullable();
            $table->foreignUlid('source_client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->foreignUlid('added_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['entry_type', 'normalized_value'], 'global_suppression_unique');
        });

        Schema::create('blocklist_check_jobs', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('uploaded_file_id')->nullable()->constrained('uploaded_files')->nullOnDelete();
            $table->foreignUlid('result_file_id')->nullable()->constrained('uploaded_files')->nullOnDelete();
            $table->string('status', 20)->default('queued');
            $table->json('column_mapping')->nullable();
            $table->unsignedInteger('total_rows')->default(0);
            $table->unsignedInteger('matched_rows')->default(0);
            $table->unsignedInteger('unmatched_rows')->default(0);
            $table->json('summary')->nullable();
            $table->text('error')->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
        });

        // ---------------------------------------------------------------
        // Case studies & messaging
        // ---------------------------------------------------------------
        Schema::create('case_studies', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('title');
            $table->string('customer_name')->nullable();
            $table->string('customer_website')->nullable();
            $table->string('customer_linkedin_url')->nullable();
            $table->foreignUlid('customer_logo_file_id')->nullable()->constrained('uploaded_files')->nullOnDelete();
            $table->string('industry')->nullable();
            $table->string('company_size')->nullable();
            $table->text('initial_problem')->nullable();
            $table->text('challenges')->nullable();
            $table->text('solution')->nullable();
            $table->text('scope_of_work')->nullable();
            $table->text('implementation_process')->nullable();
            $table->string('project_duration')->nullable();
            $table->text('short_term_outcomes')->nullable();
            $table->text('long_term_outcomes')->nullable();
            $table->text('testimonial')->nullable();
            $table->string('public_url')->nullable();
            $table->text('additional_evidence')->nullable();
            $table->text('internal_notes')->nullable();
            $table->string('visibility', 30)->default('pending_approval')->index();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('case_study_results', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('case_study_id')->constrained('case_studies')->cascadeOnDelete();
            $table->string('metric_type', 30);
            $table->text('description');
            $table->boolean('is_estimate')->default(false);
            $table->boolean('approved_for_external_use')->default(false);
            $table->timestamps();
        });

        Schema::create('case_study_permissions', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('case_study_id')->unique()->constrained('case_studies')->cascadeOnDelete();
            $table->boolean('use_customer_name')->default(false);
            $table->boolean('use_customer_logo')->default(false);
            $table->boolean('mention_results')->default(false);
            $table->boolean('share_documents')->default(false);
            $table->boolean('share_testimonial')->default(false);
            $table->boolean('share_with_prospects')->default(false);
            $table->boolean('use_anonymized')->default(false);
            $table->timestamps();
        });

        Schema::create('case_study_service_relationships', function (Blueprint $table) {
            $table->foreignUlid('case_study_id')->constrained('case_studies')->cascadeOnDelete();
            $table->foreignUlid('service_id')->constrained('services')->cascadeOnDelete();
            $table->primary(['case_study_id', 'service_id']);
        });

        Schema::create('case_study_icp_relationships', function (Blueprint $table) {
            $table->foreignUlid('case_study_id')->constrained('case_studies')->cascadeOnDelete();
            $table->foreignUlid('icp_profile_id')->constrained('icp_profiles')->cascadeOnDelete();
            $table->primary(['case_study_id', 'icp_profile_id']);
        });

        Schema::create('value_propositions', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('name');
            $table->foreignUlid('service_id')->nullable()->constrained('services')->nullOnDelete();
            $table->foreignUlid('icp_profile_id')->nullable()->constrained('icp_profiles')->nullOnDelete();
            $table->text('primary_value_proposition')->nullable();
            $table->text('one_sentence_offer')->nullable();
            $table->json('answers')->nullable();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('messaging_profiles', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('name')->default('Default');
            $table->string('tone')->nullable();
            $table->string('brand_voice')->nullable();
            $table->string('writing_style')->nullable();
            $table->string('preferred_cta')->nullable();
            $table->json('permissions')->nullable();
            $table->json('guidelines')->nullable();
            $table->json('advanced')->nullable();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('approved_claims', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->text('claim');
            $table->string('type', 20)->default('approved');
            $table->string('origin', 30)->default('client');
            $table->text('context')->nullable();
            $table->ulid('case_study_id')->nullable();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('messaging_restrictions', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('type', 30);
            $table->string('value', 1000);
            $table->text('notes')->nullable();
            $this->sourceColumns($table);
        });

        // ---------------------------------------------------------------
        // Reply handling
        // ---------------------------------------------------------------
        Schema::create('reply_scenario_templates', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('key', 100)->unique();
            $table->string('kind', 20)->default('reply')->index();
            $table->string('title');
            $table->text('example_message')->nullable();
            $table->string('default_handling_method', 40)->nullable();
            $table->text('guidance')->nullable();
            $table->boolean('is_essential')->default(false);
            $table->boolean('enforces_suppression')->default(false);
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('escalation_contacts', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('type', 30);
            $table->string('name');
            $table->string('email')->nullable();
            $table->string('phone', 50)->nullable();
            $table->foreignUlid('client_contact_id')->nullable()->constrained('client_contacts')->nullOnDelete();
            $table->text('notes')->nullable();
            $this->sourceColumns($table);
        });

        Schema::create('client_reply_scenarios', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('reply_scenario_template_id')->nullable()->constrained('reply_scenario_templates')->nullOnDelete();
            $table->string('title');
            $table->text('example_message')->nullable();
            $table->string('handling_method', 40)->nullable();
            $table->text('approved_response')->nullable();
            $table->text('instructions')->nullable();
            $table->foreignUlid('service_id')->nullable()->constrained('services')->nullOnDelete();
            $table->foreignUlid('icp_profile_id')->nullable()->constrained('icp_profiles')->nullOnDelete();
            $table->foreignUlid('escalation_contact_id')->nullable()->constrained('escalation_contacts')->nullOnDelete();
            $table->string('escalation_contact_text')->nullable();
            $table->string('follow_up_timing')->nullable();
            $table->boolean('enforces_suppression')->default(false);
            $table->boolean('is_custom')->default(false);
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('client_faqs', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->text('question');
            $table->text('answer')->nullable();
            $table->string('category')->nullable()->index();
            $table->foreignUlid('service_id')->nullable()->constrained('services')->nullOnDelete();
            $table->foreignUlid('icp_profile_id')->nullable()->constrained('icp_profiles')->nullOnDelete();
            $table->string('visibility', 20)->default('external');
            $table->text('notes')->nullable();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('reply_handling_settings', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->json('settings')->nullable();
            $table->string('source', 20)->default('admin');
            $table->json('overridden_fields')->nullable();
            $table->timestamps();
            $table->unique('client_id');
        });

        // ---------------------------------------------------------------
        // Calendars & booking
        // ---------------------------------------------------------------
        Schema::create('meeting_hosts', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('name');
            $table->string('email')->nullable();
            $table->string('job_title')->nullable();
            $table->foreignUlid('client_contact_id')->nullable()->constrained('client_contacts')->nullOnDelete();
            $table->foreignUlid('sender_profile_id')->nullable()->constrained('sender_profiles')->nullOnDelete();
            $table->boolean('is_active')->default(true);
            $this->sourceColumns($table);
        });

        Schema::create('calendar_connections', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('provider', 30)->index();
            $table->string('display_name');
            $table->string('account_owner')->nullable();
            $table->string('account_email')->nullable();
            $table->string('external_account_id')->nullable();
            $table->string('booking_url', 1000)->nullable();
            $table->string('status', 20)->default('pending')->index();
            $table->string('connection_method', 20)->default('manual');
            $table->boolean('is_test')->default(false);
            $table->boolean('is_verified')->default(false);
            $table->text('credentials')->nullable();
            $table->string('credential_hint', 12)->nullable();
            $table->json('scopes')->nullable();
            $table->timestamp('token_expires_at')->nullable();
            $table->string('oauth_state_hash', 64)->nullable()->index();
            $table->timestamp('last_synced_at')->nullable();
            $table->timestamp('last_tested_at')->nullable();
            $table->text('last_error')->nullable();
            $table->unsignedInteger('priority')->default(100);
            $table->boolean('is_enabled')->default(true);
            $table->foreignUlid('meeting_host_id')->nullable()->constrained('meeting_hosts')->nullOnDelete();
            $table->foreignUlid('backup_host_id')->nullable()->constrained('meeting_hosts')->nullOnDelete();
            $table->json('service_ids')->nullable();
            $table->json('icp_profile_ids')->nullable();
            $table->string('created_by_type', 20)->default('user');
            $table->string('created_by_id', 26)->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('calendar_event_types', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('calendar_connection_id')->constrained('calendar_connections')->cascadeOnDelete();
            $table->string('external_id', 500);
            $table->string('name');
            $table->unsignedInteger('duration_minutes')->nullable();
            $table->string('booking_url', 1000)->nullable();
            $table->boolean('is_active')->default(true);
            $table->boolean('is_selected')->default(false);
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->unique(['calendar_connection_id', 'external_id'], 'cal_event_type_unique');
        });

        Schema::create('calendar_routing_rules', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('name');
            $table->unsignedInteger('priority')->default(100);
            $table->string('match', 5)->default('all');
            $table->json('conditions')->nullable();
            $table->foreignUlid('target_connection_id')->nullable()->constrained('calendar_connections')->nullOnDelete();
            $table->foreignUlid('target_host_id')->nullable()->constrained('meeting_hosts')->nullOnDelete();
            $table->foreignUlid('fallback_connection_id')->nullable()->constrained('calendar_connections')->nullOnDelete();
            $table->boolean('is_fallback_rule')->default(false);
            $table->boolean('is_enabled')->default(true);
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('meeting_preferences', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('meeting_host_id')->nullable()->constrained('meeting_hosts')->nullOnDelete();
            $table->string('host_name')->nullable();
            $table->string('host_email')->nullable();
            $table->unsignedInteger('duration_minutes')->nullable();
            $table->string('platform')->nullable();
            $table->string('timezone', 64)->nullable();
            $table->json('available_days')->nullable();
            $table->string('preferred_hours')->nullable();
            $table->unsignedInteger('minimum_notice_hours')->nullable();
            $table->unsignedInteger('max_per_day')->nullable();
            $table->unsignedInteger('max_per_week')->nullable();
            $table->unsignedInteger('buffer_minutes')->nullable();
            $table->boolean('allow_same_day')->nullable();
            $table->boolean('allow_weekends')->nullable();
            $table->json('details')->nullable();
            $this->sourceColumns($table);
        });

        Schema::create('meeting_scenarios', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->foreignUlid('reply_scenario_template_id')->nullable()->constrained('reply_scenario_templates')->nullOnDelete();
            $table->string('title');
            $table->string('handling_method', 40)->nullable();
            $table->text('instructions')->nullable();
            $table->string('escalation_contact_text')->nullable();
            $table->boolean('is_custom')->default(false);
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('meeting_qualification_rules', function (Blueprint $table) {
            $this->clientColumn($table);
            $table->string('name')->default('Default');
            $table->foreignUlid('service_id')->nullable()->constrained('services')->nullOnDelete();
            $table->foreignUlid('icp_profile_id')->nullable()->constrained('icp_profiles')->nullOnDelete();
            $table->text('qualified_definition')->nullable();
            $table->string('minimum_company_size')->nullable();
            $table->decimal('minimum_budget', 14, 2)->nullable();
            $table->string('currency', 3)->default('USD');
            $table->boolean('requires_purchasing_authority')->nullable();
            $table->boolean('requires_immediate_need')->nullable();
            $table->boolean('exploratory_acceptable')->nullable();
            $table->boolean('influencers_acceptable')->nullable();
            $table->boolean('non_decision_makers_acceptable')->nullable();
            $table->json('details')->nullable();
            $this->approvalColumns($table);
            $this->sourceColumns($table);
        });

        Schema::create('integration_webhook_events', function (Blueprint $table) {
            $table->id();
            $table->string('provider', 30);
            $table->string('event_id', 191);
            $table->string('event_type', 100)->nullable();
            $table->foreignUlid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->json('payload')->nullable();
            $table->boolean('signature_valid')->default(false);
            $table->timestamp('processed_at')->nullable();
            $table->text('error')->nullable();
            $table->timestamps();
            $table->unique(['provider', 'event_id']);
        });
    }

    public function down(): void
    {
        foreach ([
            'integration_webhook_events', 'meeting_qualification_rules', 'meeting_scenarios', 'meeting_preferences',
            'calendar_routing_rules', 'calendar_event_types', 'calendar_connections', 'meeting_hosts',
            'reply_handling_settings', 'client_faqs', 'client_reply_scenarios', 'escalation_contacts',
            'reply_scenario_templates', 'messaging_restrictions', 'approved_claims', 'messaging_profiles',
            'value_propositions', 'case_study_icp_relationships', 'case_study_service_relationships',
            'case_study_permissions', 'case_study_results', 'case_studies', 'blocklist_check_jobs',
            'global_suppression_entries', 'blocklist_entries', 'blocklist_import_rows', 'blocklist_imports',
            'service_icp_relationships', 'icp_example_companies', 'icp_exclusions', 'icp_buying_signals',
            'icp_job_titles', 'icp_locations', 'icp_industries', 'icp_profiles', 'service_offers',
            'service_outcomes', 'services', 'email_infrastructure', 'client_domains', 'sender_authorizations',
            'sender_profiles',
        ] as $tableName) {
            Schema::dropIfExists($tableName);
        }
    }
};
