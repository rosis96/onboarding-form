<?php

namespace App\Services;

use App\Models\ClarificationRequest;
use App\Models\ClarificationResponse;
use App\Models\ClientFormInstance;
use App\Models\SectionReview;
use App\Models\User;
use App\Notifications\ClarificationRequested;
use App\Notifications\SubmissionApproved;
use App\Services\Forms\FormSchema;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Section reviews, clarification requests, reopening and approval of client submissions.
 */
class ReviewService
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly ClientStatusService $statuses,
        private readonly ReadinessService $readiness,
        private readonly NotificationDispatcher $dispatcher,
        private readonly AccessLinkService $links,
    ) {}

    public function reviewSection(ClientFormInstance $instance, string $sectionKey, string $status, ?string $comment, User $user): SectionReview
    {
        $schema = new FormSchema($instance->templateVersion->schema ?? []);
        if (! $schema->section($sectionKey)) {
            throw ValidationException::withMessages(['section_key' => 'Unknown section.']);
        }

        $review = SectionReview::updateOrCreate(
            ['client_form_instance_id' => $instance->id, 'section_key' => $sectionKey],
            [
                'client_id' => $instance->client_id,
                'submission_revision_id' => $instance->submission?->revisions()->value('id'),
                'status' => $status,
                'comment' => $comment,
                'reviewed_by' => $user->id,
                'reviewed_at' => now(),
            ],
        );
        $this->audit->user($user, 'submission.section_reviewed', $instance, ['section' => $sectionKey, 'status' => $status]);

        return $review;
    }

    /**
     * @param  array<int, array{field_key: string|null, section_key?: string|null, message: string}>  $items
     * @return array<int, ClarificationRequest>
     */
    public function requestClarifications(ClientFormInstance $instance, array $items, User $user, bool $notify = true): array
    {
        if (! in_array($instance->status, ['submitted', 'approved', 'changes_requested'], true)) {
            throw ValidationException::withMessages(['items' => 'Clarifications can be requested once the form has been submitted.']);
        }

        $schema = new FormSchema($instance->templateVersion->schema ?? []);
        $revision = $instance->submission?->revisions()->first();
        $created = [];

        DB::transaction(function () use ($instance, $items, $user, $schema, $revision, &$created) {
            $scope = $instance->editable_scope ?? ['mode' => 'fields', 'fields' => [], 'sections' => []];
            if (($scope['mode'] ?? 'none') === 'none') {
                $scope = ['mode' => 'fields', 'fields' => [], 'sections' => []];
            }

            foreach ($items as $item) {
                $fieldKey = $item['field_key'] ?? null;
                $topKey = $fieldKey ? explode('.', $fieldKey)[0] : null;
                $field = $topKey ? $schema->field($topKey) : null;
                if ($fieldKey && ! $field) {
                    throw ValidationException::withMessages(['items' => "Unknown field \"{$fieldKey}\"."]);
                }
                $sectionKey = $field['section_key'] ?? ($item['section_key'] ?? null);

                $created[] = ClarificationRequest::create([
                    'client_id' => $instance->client_id,
                    'client_form_instance_id' => $instance->id,
                    'submission_revision_id' => $revision?->id,
                    'section_key' => $sectionKey,
                    'field_key' => $fieldKey,
                    'field_label' => $fieldKey ? $schema->label($fieldKey) : null,
                    'message' => $item['message'],
                    'status' => 'open',
                    'previous_value' => $topKey ? ['value' => $revision?->data[$topKey] ?? null] : null,
                    'requested_by' => $user->id,
                ]);

                if ($topKey) {
                    $scope['fields'][] = $topKey;
                } elseif ($sectionKey) {
                    $scope['sections'][] = $sectionKey;
                }
            }

            $scope['fields'] = array_values(array_unique($scope['fields'] ?? []));
            $scope['sections'] = array_values(array_unique($scope['sections'] ?? []));
            $instance->forceFill(['status' => 'changes_requested', 'editable_scope' => $scope, 'approved_at' => null, 'approved_by' => null])->save();
            foreach (array_unique(array_filter(array_column($created, 'section_key'))) as $section) {
                SectionReview::where('client_form_instance_id', $instance->id)->where('section_key', $section)->update(['status' => 'flagged']);
            }
        });

        $this->statuses->refresh($instance->client, 'user', $user->id);
        $this->audit->user($user, 'submission.clarification_requested', $instance, ['count' => count($created), 'fields' => array_column($created, 'field_key')]);

        if ($notify) {
            $this->notifyClient($instance, $created);
        }

        return $created;
    }

    /**
     * @param  array<int, ClarificationRequest>  $requests
     */
    public function notifyClient(ClientFormInstance $instance, array $requests): void
    {
        $client = $instance->client;
        if (! $client->primary_contact_email || $requests === []) {
            return;
        }
        $link = $instance->accessLinks()->where('status', 'active')->latest()->first();
        $url = $link && $link->isUsable() ? $this->links->url($link->kind, (string) $link->token_encrypted) : null;

        $this->dispatcher->toEmail(
            $client->primary_contact_email,
            new ClarificationRequested(array_map(fn ($r) => ['label' => $r->field_label, 'message' => $r->message], $requests), $url),
            'clarification:'.implode(',', array_map(fn ($r) => $r->id, $requests)),
            $client,
        );
        ClarificationRequest::whereIn('id', array_map(fn ($r) => $r->id, $requests))->update(['client_notified_at' => now()]);
    }

    public function resolve(ClarificationRequest $request, User $user, ?string $note = null): ClarificationRequest
    {
        DB::transaction(function () use ($request, $user, $note) {
            if ($note) {
                ClarificationResponse::create([
                    'clarification_request_id' => $request->id,
                    'responder_type' => 'user',
                    'responder_id' => $user->id,
                    'responder_label' => $user->name,
                    'message' => $note,
                    'created_at' => now(),
                ]);
            }
            $request->forceFill(['status' => 'resolved', 'resolved_by' => $user->id, 'resolved_at' => now()])->save();
        });
        $this->audit->user($user, 'clarification.resolved', $request);

        return $request->refresh();
    }

    public function cancel(ClarificationRequest $request, User $user): ClarificationRequest
    {
        $request->forceFill(['status' => 'cancelled', 'resolved_by' => $user->id, 'resolved_at' => now()])->save();
        $instance = $request->formInstance;

        // If nothing remains open, lock the form again.
        if ($instance->status === 'changes_requested' && ! $instance->clarificationRequests()->where('status', 'open')->exists()) {
            $instance->forceFill(['status' => 'submitted', 'editable_scope' => null])->save();
            $this->statuses->refresh($instance->client, 'user', $user->id);
        }
        $this->audit->user($user, 'clarification.cancelled', $request);

        return $request->refresh();
    }

    /**
     * @param  array<int, string>  $sections
     * @param  array<int, string>  $fields
     */
    public function reopen(ClientFormInstance $instance, string $mode, array $sections, array $fields, User $user, ?string $message = null): ClientFormInstance
    {
        $scope = match ($mode) {
            'all' => ['mode' => 'all', 'fields' => [], 'sections' => []],
            default => ['mode' => 'fields', 'fields' => array_values($fields), 'sections' => array_values($sections)],
        };
        if ($scope['mode'] === 'fields' && $scope['fields'] === [] && $scope['sections'] === []) {
            throw ValidationException::withMessages(['sections' => 'Choose at least one section or question to reopen.']);
        }

        $instance->forceFill(['status' => 'changes_requested', 'editable_scope' => $scope, 'approved_at' => null, 'approved_by' => null])->save();
        $this->statuses->refresh($instance->client, 'user', $user->id);
        $this->audit->user($user, 'submission.reopened', $instance, ['mode' => $mode, 'sections' => $sections, 'fields' => $fields]);

        if ($message) {
            $this->requestClarifications($instance, [['field_key' => null, 'section_key' => $sections[0] ?? null, 'message' => $message]], $user);
        }

        return $instance;
    }

    public function approve(ClientFormInstance $instance, User $user): ClientFormInstance
    {
        if ($instance->status !== 'submitted') {
            throw ValidationException::withMessages(['status' => $instance->status === 'changes_requested'
                ? 'This form has open clarification requests. Resolve or cancel them first.'
                : 'Only submitted forms can be approved.']);
        }

        DB::transaction(function () use ($instance, $user) {
            $instance->clarificationRequests()->where('status', 'responded')->update(['status' => 'resolved', 'resolved_by' => $user->id, 'resolved_at' => now()]);
            $instance->forceFill(['status' => 'approved', 'approved_at' => now(), 'approved_by' => $user->id])->save();
            $schema = new FormSchema($instance->templateVersion->schema ?? []);
            foreach ($schema->sections() as $section) {
                SectionReview::updateOrCreate(
                    ['client_form_instance_id' => $instance->id, 'section_key' => $section['key']],
                    ['client_id' => $instance->client_id, 'status' => 'approved', 'reviewed_by' => $user->id, 'reviewed_at' => now()],
                );
            }
        });

        $client = $instance->client;
        $this->statuses->refresh($client, 'user', $user->id);
        $this->readiness->recalculate($client);
        $this->audit->user($user, 'submission.approved', $instance, ['kind' => $instance->kind]);

        if ($client->primary_contact_email) {
            $nextUrl = null;
            if ($instance->kind === 'onboarding' && $client->setting('show_infrastructure_after_onboarding', true)) {
                $infra = $client->accessLinks()->where('kind', 'infrastructure')->where('status', 'active')->latest()->first();
                $nextUrl = $infra && $infra->isUsable() && $client->infrastructure_status !== 'approved' ? $this->links->url('infrastructure', (string) $infra->token_encrypted) : null;
            }
            $this->dispatcher->toEmail($client->primary_contact_email, new SubmissionApproved($instance->kind, $nextUrl), "approved:{$instance->id}:".$instance->approved_at?->timestamp, $client);
        }

        return $instance->refresh();
    }

    /**
     * Field-level differences between two revision snapshots.
     *
     * @param  array<string, mixed>  $before
     * @param  array<string, mixed>  $after
     * @return array<int, array{key: string, label: string|null, section: string|null, before: mixed, after: mixed}>
     */
    public function diff(FormSchema $schema, array $before, array $after): array
    {
        $changes = [];
        $keys = array_unique([...array_keys($before), ...array_keys($after)]);
        foreach ($keys as $key) {
            if (json_encode($before[$key] ?? null) === json_encode($after[$key] ?? null)) {
                continue;
            }
            $field = $schema->field($key);
            $changes[] = [
                'key' => $key,
                'label' => $field['label'] ?? $key,
                'section' => $field['section_key'] ?? null,
                'before' => $before[$key] ?? null,
                'after' => $after[$key] ?? null,
            ];
        }

        return $changes;
    }
}
