<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Client management, dynamic form engine, secure access links and file storage.
     */
    public function up(): void
    {
        Schema::create('clients', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('reference', 20)->unique();
            $table->string('company_name');
            $table->string('website')->nullable();
            $table->string('business_email')->nullable();
            $table->string('linkedin_url')->nullable();
            $table->string('industry')->nullable()->index();
            $table->string('hq_country', 2)->nullable();
            $table->string('hq_city')->nullable();
            $table->string('timezone', 64)->nullable();
            $table->string('company_size', 32)->nullable();
            $table->text('subsidiaries')->nullable();
            $table->json('company_details')->nullable();
            $table->ulid('logo_file_id')->nullable();
            $table->string('primary_contact_name')->nullable();
            $table->string('primary_contact_email')->nullable();
            $table->foreignUlid('account_manager_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('status', 40)->default('not_started')->index();
            $table->string('onboarding_status', 40)->default('not_started')->index();
            $table->string('infrastructure_status', 40)->default('not_started')->index();
            $table->unsignedTinyInteger('onboarding_progress')->default(0);
            $table->unsignedTinyInteger('infrastructure_progress')->default(0);
            $table->unsignedTinyInteger('readiness_progress')->default(0);
            $table->boolean('is_demo')->default(false);
            $table->timestamp('last_activity_at')->nullable()->index();
            $table->date('target_launch_date')->nullable();
            $table->json('overridden_fields')->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index('created_at');
        });

        Schema::create('uploaded_files', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->nullable()->constrained('clients')->restrictOnDelete();
            $table->string('disk', 32);
            $table->string('path');
            $table->string('original_name');
            $table->string('display_name');
            $table->string('mime_type', 150);
            $table->string('extension', 16);
            $table->unsignedBigInteger('size');
            $table->string('checksum', 64)->nullable();
            $table->string('category', 50)->default('general')->index();
            $table->string('status', 30)->default('pending_scan')->index();
            $table->timestamp('scanned_at')->nullable();
            $table->string('scan_result')->nullable();
            $table->ulid('form_instance_id')->nullable()->index();
            $table->string('field_key', 100)->nullable();
            $table->string('uploaded_by_type', 20);
            $table->string('uploaded_by_id', 26)->nullable();
            $table->json('metadata')->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['client_id', 'category']);
        });

        Schema::table('clients', function (Blueprint $table) {
            $table->foreign('logo_file_id')->references('id')->on('uploaded_files')->nullOnDelete();
        });

        Schema::create('file_relationships', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('uploaded_file_id')->constrained('uploaded_files')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('related_type', 60);
            $table->string('related_id', 26);
            $table->string('purpose', 50)->nullable();
            $table->timestamps();
            $table->unique(['uploaded_file_id', 'related_type', 'related_id'], 'file_rel_unique');
            $table->index(['related_type', 'related_id']);
        });

        Schema::create('client_contacts', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('first_name');
            $table->string('last_name')->nullable();
            $table->string('job_title')->nullable();
            $table->string('email')->nullable();
            $table->string('phone', 50)->nullable();
            $table->json('roles')->nullable();
            $table->boolean('is_primary')->default(false);
            $table->string('preferred_channel', 50)->nullable();
            $table->string('preferred_hours')->nullable();
            $table->boolean('receives_campaign_updates')->default(false);
            $table->text('notes')->nullable();
            $table->string('source', 20)->default('admin');
            $table->string('source_item_uid', 26)->nullable();
            $table->json('overridden_fields')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['client_id', 'source_item_uid']);
        });

        Schema::create('client_assignments', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->cascadeOnDelete();
            $table->foreignUlid('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('role', 40)->default('account_manager');
            $table->timestamps();
            $table->unique(['client_id', 'user_id', 'role']);
            $table->index('user_id');
        });

        Schema::create('client_status_history', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('client_id')->constrained('clients')->cascadeOnDelete();
            $table->string('scope', 20)->default('overall');
            $table->string('from_status', 40)->nullable();
            $table->string('to_status', 40);
            $table->string('changed_by_type', 20);
            $table->string('changed_by_id', 26)->nullable();
            $table->string('note')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['client_id', 'created_at']);
        });

        Schema::create('client_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('client_id')->constrained('clients')->cascadeOnDelete();
            $table->string('key', 100);
            $table->json('value')->nullable();
            $table->timestamps();
            $table->unique(['client_id', 'key']);
        });

        // ---------------------------------------------------------------
        // Dynamic forms
        // ---------------------------------------------------------------
        Schema::create('form_templates', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('name');
            $table->string('slug')->unique();
            $table->string('kind', 30)->index();
            $table->text('description')->nullable();
            $table->string('status', 20)->default('active')->index();
            $table->boolean('is_default')->default(false);
            $table->ulid('published_version_id')->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
        });

        Schema::create('form_template_versions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('form_template_id')->constrained('form_templates')->restrictOnDelete();
            $table->unsignedInteger('version_number');
            $table->string('status', 20)->default('draft')->index();
            $table->json('schema')->nullable();
            $table->string('schema_hash', 64)->nullable();
            $table->ulid('based_on_version_id')->nullable();
            $table->foreignUlid('client_id')->nullable()->constrained('clients')->restrictOnDelete();
            $table->text('notes')->nullable();
            $table->timestamp('published_at')->nullable();
            $table->foreignUlid('published_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['form_template_id', 'client_id', 'version_number'], 'ftv_unique_number');
        });

        Schema::table('form_templates', function (Blueprint $table) {
            $table->foreign('published_version_id')->references('id')->on('form_template_versions')->nullOnDelete();
        });

        Schema::create('form_sections', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('form_template_version_id')->constrained('form_template_versions')->cascadeOnDelete();
            $table->string('uid', 26);
            $table->string('key', 100);
            $table->string('title');
            $table->text('description')->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->json('conditions')->nullable();
            $table->json('settings')->nullable();
            $table->timestamps();
            $table->unique(['form_template_version_id', 'key']);
        });

        Schema::create('form_fields', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('form_template_version_id')->constrained('form_template_versions')->cascadeOnDelete();
            $table->foreignUlid('form_section_id')->constrained('form_sections')->cascadeOnDelete();
            $table->ulid('parent_field_id')->nullable()->index();
            $table->string('uid', 26)->index();
            $table->string('key', 100);
            $table->string('type', 40);
            $table->string('label', 500);
            $table->text('description')->nullable();
            $table->string('placeholder')->nullable();
            $table->text('example')->nullable();
            $table->json('default_value')->nullable();
            $table->boolean('required')->default(false);
            $table->json('validation')->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->string('visibility', 20)->default('standard');
            $table->string('sensitivity', 20)->default('normal');
            $table->boolean('export_visible')->default(true);
            $table->json('departments')->nullable();
            $table->json('entity_mapping')->nullable();
            $table->json('settings')->nullable();
            $table->boolean('is_archived')->default(false);
            $table->timestamps();
            $table->index(['form_template_version_id', 'key']);
        });

        Schema::create('form_field_options', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('form_field_id')->constrained('form_fields')->cascadeOnDelete();
            $table->string('value');
            $table->string('label');
            $table->unsignedInteger('position')->default(0);
        });

        Schema::create('form_conditional_rules', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('form_template_version_id')->constrained('form_template_versions')->cascadeOnDelete();
            $table->string('target_type', 20);
            $table->string('target_key', 100);
            $table->string('logic', 5)->default('and');
            $table->unsignedSmallInteger('group_index')->default(0);
            $table->string('source_field_key', 100);
            $table->string('operator', 30);
            $table->json('value')->nullable();
            $table->index(['form_template_version_id', 'target_key']);
        });

        Schema::create('client_form_instances', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->foreignUlid('form_template_id')->constrained('form_templates')->restrictOnDelete();
            $table->foreignUlid('form_template_version_id')->constrained('form_template_versions')->restrictOnDelete();
            $table->string('kind', 30);
            $table->string('status', 30)->default('not_started')->index();
            $table->unsignedTinyInteger('progress')->default(0);
            $table->string('last_section_key', 100)->nullable();
            $table->json('editable_scope')->nullable();
            $table->boolean('is_enabled')->default(true);
            $table->timestamp('started_at')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->foreignUlid('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('due_at')->nullable();
            $table->unsignedSmallInteger('reminders_sent')->default(0);
            $table->timestamp('last_reminder_at')->nullable();
            $table->timestamps();
            $table->unique(['client_id', 'kind']);
        });

        Schema::create('form_submissions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_form_instance_id')->unique()->constrained('client_form_instances')->restrictOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->json('data')->nullable();
            $table->unsignedInteger('lock_version')->default(0);
            $table->string('last_mutation_id', 64)->nullable();
            $table->unsignedInteger('current_revision_number')->default(0);
            $table->timestamp('last_saved_at')->nullable();
            $table->timestamps();
        });

        Schema::create('submission_revisions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('form_submission_id')->constrained('form_submissions')->restrictOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->foreignUlid('form_template_version_id')->constrained('form_template_versions')->restrictOnDelete();
            $table->unsignedInteger('revision_number');
            $table->string('reason', 40)->default('submission');
            $table->json('data');
            $table->json('changed_keys')->nullable();
            $table->string('submitted_by_type', 20);
            $table->string('submitted_by_id', 26)->nullable();
            $table->string('submitted_by_label')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->unique(['form_submission_id', 'revision_number']);
        });

        Schema::create('form_answers', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('form_submission_id')->constrained('form_submissions')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('field_uid', 26)->nullable();
            $table->string('field_key', 100);
            $table->string('section_key', 100)->nullable();
            $table->json('value')->nullable();
            $table->timestamps();
            $table->unique(['form_submission_id', 'field_key']);
        });

        Schema::create('form_repeatable_groups', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('form_submission_id')->constrained('form_submissions')->cascadeOnDelete();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('field_key', 100);
            $table->string('item_uid', 26);
            $table->unsignedInteger('position')->default(0);
            $table->json('data')->nullable();
            $table->timestamps();
            $table->unique(['form_submission_id', 'field_key', 'item_uid'], 'frg_unique_item');
        });

        Schema::table('uploaded_files', function (Blueprint $table) {
            $table->foreign('form_instance_id')->references('id')->on('client_form_instances')->nullOnDelete();
        });

        // ---------------------------------------------------------------
        // Secure client access links & sessions
        // ---------------------------------------------------------------
        Schema::create('client_access_links', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->foreignUlid('client_form_instance_id')->constrained('client_form_instances')->restrictOnDelete();
            $table->string('kind', 30);
            $table->string('token_hash', 64)->unique();
            $table->text('token_encrypted');
            $table->string('token_hint', 8);
            $table->string('status', 20)->default('active')->index();
            $table->boolean('require_otp')->default(false);
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('last_accessed_at')->nullable();
            $table->unsignedInteger('access_count')->default(0);
            $table->timestamp('last_sent_at')->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('revoked_at')->nullable();
            $table->foreignUlid('revoked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['client_id', 'kind']);
        });

        Schema::create('client_form_sessions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->cascadeOnDelete();
            $table->foreignUlid('client_form_instance_id')->constrained('client_form_instances')->cascadeOnDelete();
            $table->foreignUlid('client_access_link_id')->constrained('client_access_links')->cascadeOnDelete();
            $table->string('session_hash', 64)->unique();
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 500)->nullable();
            $table->string('otp_code_hash', 64)->nullable();
            $table->string('otp_sent_to')->nullable();
            $table->timestamp('otp_expires_at')->nullable();
            $table->unsignedTinyInteger('otp_attempts')->default(0);
            $table->timestamp('otp_verified_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('last_seen_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::table('uploaded_files', function (Blueprint $table) {
            $table->dropForeign(['form_instance_id']);
        });
        Schema::table('clients', function (Blueprint $table) {
            $table->dropForeign(['logo_file_id']);
        });
        Schema::table('form_templates', function (Blueprint $table) {
            $table->dropForeign(['published_version_id']);
        });
        foreach ([
            'client_form_sessions', 'client_access_links', 'form_repeatable_groups', 'form_answers',
            'submission_revisions', 'form_submissions', 'client_form_instances', 'form_conditional_rules',
            'form_field_options', 'form_fields', 'form_sections', 'form_template_versions', 'form_templates',
            'client_settings', 'client_status_history', 'client_assignments', 'client_contacts',
            'file_relationships', 'uploaded_files', 'clients',
        ] as $tableName) {
            Schema::dropIfExists($tableName);
        }
    }
};
