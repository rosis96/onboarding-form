<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Review workflow, readiness, exports, notifications, audit log and settings.
     */
    public function up(): void
    {
        Schema::create('internal_notes', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->foreignUlid('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('department', 50)->nullable()->index();
            $table->string('type', 30)->default('observation');
            $table->string('title')->nullable();
            $table->text('body');
            $table->boolean('is_pinned')->default(false);
            $table->boolean('is_task')->default(false);
            $table->timestamp('due_at')->nullable()->index();
            $table->timestamp('completed_at')->nullable();
            $table->foreignUlid('completed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('related_section', 100)->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['client_id', 'created_at']);
        });

        Schema::create('section_reviews', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->foreignUlid('client_form_instance_id')->constrained('client_form_instances')->restrictOnDelete();
            $table->foreignUlid('submission_revision_id')->nullable()->constrained('submission_revisions')->nullOnDelete();
            $table->string('section_key', 100);
            $table->string('status', 20)->default('pending');
            $table->text('comment')->nullable();
            $table->foreignUlid('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
            $table->unique(['client_form_instance_id', 'section_key']);
        });

        Schema::create('clarification_requests', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->restrictOnDelete();
            $table->foreignUlid('client_form_instance_id')->constrained('client_form_instances')->restrictOnDelete();
            $table->foreignUlid('submission_revision_id')->nullable()->constrained('submission_revisions')->nullOnDelete();
            $table->string('section_key', 100)->nullable();
            $table->string('field_key', 100)->nullable();
            $table->string('field_label', 500)->nullable();
            $table->text('message');
            $table->string('status', 20)->default('open')->index();
            $table->json('previous_value')->nullable();
            $table->foreignUlid('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('client_notified_at')->nullable();
            $table->timestamp('responded_at')->nullable();
            $table->foreignUlid('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['client_form_instance_id', 'status']);
        });

        Schema::create('clarification_responses', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('clarification_request_id')->constrained('clarification_requests')->cascadeOnDelete();
            $table->string('responder_type', 20);
            $table->string('responder_id', 26)->nullable();
            $table->string('responder_label')->nullable();
            $table->text('message')->nullable();
            $table->json('answer_value')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('readiness_checklist_templates', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('name');
            $table->text('description')->nullable();
            $table->boolean('is_default')->default(false);
            $table->timestamps();
        });

        Schema::create('readiness_checklist_items', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('readiness_checklist_template_id')->constrained('readiness_checklist_templates', indexName: 'rci_template_fk')->cascadeOnDelete();
            $table->string('key', 100);
            $table->string('label');
            $table->text('description')->nullable();
            $table->string('department', 50)->nullable();
            $table->boolean('is_blocking')->default(true);
            $table->string('rule', 100)->default('manual');
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
            $table->unique(['readiness_checklist_template_id', 'key'], 'readiness_item_unique');
        });

        Schema::create('client_readiness_items', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->constrained('clients')->cascadeOnDelete();
            $table->foreignUlid('readiness_checklist_item_id')->nullable()->constrained('readiness_checklist_items')->nullOnDelete();
            $table->string('key', 100);
            $table->string('label');
            $table->string('department', 50)->nullable();
            $table->boolean('is_blocking')->default(true);
            $table->string('rule', 100)->default('manual');
            $table->string('auto_status', 20)->default('incomplete');
            $table->string('manual_status', 20)->nullable();
            $table->string('status', 20)->default('incomplete')->index();
            $table->string('detail')->nullable();
            $table->text('notes')->nullable();
            $table->foreignUlid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('completed_at')->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
            $table->unique(['client_id', 'key']);
        });

        Schema::create('export_jobs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->foreignUlid('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('scope', 30)->default('client');
            $table->string('department', 50)->nullable();
            $table->json('categories')->nullable();
            $table->json('fields')->nullable();
            $table->json('filters')->nullable();
            $table->string('format', 10);
            $table->boolean('include_internal_notes')->default(false);
            $table->boolean('include_attachments')->default(false);
            $table->string('status', 20)->default('queued')->index();
            $table->text('error')->nullable();
            $table->string('idempotency_key', 64)->nullable()->unique();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });

        Schema::create('export_files', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('export_job_id')->constrained('export_jobs')->cascadeOnDelete();
            $table->string('disk', 32);
            $table->string('path');
            $table->string('filename');
            $table->string('mime_type', 150);
            $table->unsignedBigInteger('size')->default(0);
            $table->unsignedInteger('download_count')->default(0);
            $table->timestamps();
        });

        Schema::create('notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('type');
            $table->string('notifiable_type');
            $table->string('notifiable_id', 26);
            $table->text('data');
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
            $table->index(['notifiable_type', 'notifiable_id']);
        });

        Schema::create('notification_preferences', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('notification_type', 100);
            $table->boolean('mail')->default(true);
            $table->boolean('database')->default(true);
            $table->timestamps();
            $table->unique(['user_id', 'notification_type']);
        });

        Schema::create('notification_dispatches', function (Blueprint $table) {
            $table->id();
            $table->string('dedupe_key', 191)->unique();
            $table->string('notification_type', 100);
            $table->string('recipient', 191);
            $table->foreignUlid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->string('actor_type', 20);
            $table->string('actor_id', 26)->nullable();
            $table->string('actor_label')->nullable();
            $table->string('action', 100)->index();
            $table->string('resource_type', 60)->nullable();
            $table->string('resource_id', 26)->nullable();
            $table->ulid('client_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 500)->nullable();
            $table->json('metadata')->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
            $table->index(['resource_type', 'resource_id']);
            $table->index(['actor_type', 'actor_id']);
        });

        Schema::create('application_settings', function (Blueprint $table) {
            $table->id();
            $table->string('key', 100)->unique();
            $table->string('group', 50)->index();
            $table->json('value')->nullable();
            $table->foreignUlid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('integration_settings', function (Blueprint $table) {
            $table->id();
            $table->string('provider', 30)->unique();
            $table->boolean('is_enabled')->default(false);
            $table->string('environment', 20)->default('test');
            $table->json('config')->nullable();
            $table->text('secrets')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->foreignUlid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach ([
            'integration_settings', 'application_settings', 'audit_logs', 'notification_dispatches',
            'notification_preferences', 'notifications', 'export_files', 'export_jobs', 'client_readiness_items',
            'readiness_checklist_items', 'readiness_checklist_templates', 'clarification_responses',
            'clarification_requests', 'section_reviews', 'internal_notes',
        ] as $tableName) {
            Schema::dropIfExists($tableName);
        }
    }
};
