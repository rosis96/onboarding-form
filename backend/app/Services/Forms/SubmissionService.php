<?php

namespace App\Services\Forms;

use App\Events\FormSubmitted;
use App\Exceptions\ConflictException;
use App\Exceptions\FormLockedException;
use App\Models\ClarificationRequest;
use App\Models\ClarificationResponse;
use App\Models\ClientFormInstance;
use App\Models\FormSubmission;
use App\Models\SubmissionRevision;
use App\Services\AuditLogger;
use App\Services\ClientStatusService;
use App\Services\ReadinessService;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Final submission: validation, immutable revision, structured-record sync and follow-up.
 */
class SubmissionService
{
    public function __construct(
        private readonly FormValidator $validator,
        private readonly EntitySyncService $sync,
        private readonly ClientStatusService $statuses,
        private readonly ReadinessService $readiness,
        private readonly AnswerService $answers,
        private readonly AuditLogger $audit,
    ) {}

    /**
     * Validate a full submission without saving.
     *
     * @return array{valid: bool, errors: array<string, array<int, string>>, completion: array<string, mixed>}
     */
    public function check(ClientFormInstance $instance): array
    {
        $schema = $this->answers->schemaFor($instance);
        $data = $instance->submission?->data ?? [];
        $errors = $this->validator->validate($schema, $data, true);

        return ['valid' => $errors === [], 'errors' => $errors, 'completion' => $schema->completion($data)];
    }

    /**
     * @param  array{type: string, id: string|null, label: string|null, ip: string|null}  $actor
     */
    public function submit(ClientFormInstance $instance, array $actor, ?int $expectedVersion = null): SubmissionRevision
    {
        $scope = $instance->editability();
        if ($scope['mode'] === 'none') {
            throw new FormLockedException('This form has already been submitted.');
        }
        if (! $instance->is_enabled) {
            throw new FormLockedException('This form is currently disabled.');
        }

        $schema = $this->answers->schemaFor($instance);
        $isClarification = $instance->status === 'changes_requested';

        $revision = DB::transaction(function () use ($instance, $schema, $actor, $expectedVersion, $isClarification) {
            $submission = $this->answers->submissionFor($instance);
            /** @var FormSubmission $submission */
            $submission = FormSubmission::whereKey($submission->id)->lockForUpdate()->firstOrFail();

            if ($expectedVersion !== null && $expectedVersion !== $submission->lock_version) {
                throw new ConflictException('Your answers changed in another window. Review the latest version before submitting.', [
                    'server_version' => $submission->lock_version,
                ]);
            }

            $data = $submission->data ?? [];
            $errors = $this->validator->validate($schema, $data, true);
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }

            $visible = $schema->visibleAnswers($data);
            $previous = $submission->revisions()->first();
            $changed = $previous ? $this->changedKeys($previous->data, $visible) : array_keys($visible);
            $number = $submission->current_revision_number + 1;

            $revision = SubmissionRevision::create([
                'form_submission_id' => $submission->id,
                'client_id' => $instance->client_id,
                'form_template_version_id' => $instance->form_template_version_id,
                'revision_number' => $number,
                'reason' => $isClarification ? 'clarification_response' : ($previous ? 'resubmission' : 'submission'),
                'data' => $visible,
                'changed_keys' => $changed,
                'submitted_by_type' => $actor['type'],
                'submitted_by_id' => $actor['id'],
                'submitted_by_label' => $actor['label'],
                'created_at' => now(),
            ]);

            $submission->forceFill(['current_revision_number' => $number])->save();

            $completion = $schema->completion($data);
            $instance->forceFill([
                'status' => 'submitted',
                'submitted_at' => now(),
                'progress' => $completion['percent'],
                'editable_scope' => null,
            ])->save();

            $this->respondToClarifications($instance, $revision, $visible, $actor);

            $client = $instance->client;
            $this->sync->sync($client, $schema, $visible, $actor['ip']);
            $this->statuses->refresh($client, $actor['type'], $actor['id']);
            $this->readiness->recalculate($client);

            return $revision;
        });

        $this->audit->actor($actor, $isClarification ? 'form.clarification_submitted' : 'form.submitted', $instance, ['kind' => $instance->kind, 'revision' => $revision->revision_number, 'changed' => count($revision->changed_keys ?? [])], $instance->client_id);

        FormSubmitted::dispatch($instance->refresh(), $revision, $isClarification);

        return $revision;
    }

    /**
     * Open clarification requests for this form are marked "responded" with the new answer.
     *
     * @param  array<string, mixed>  $visible
     * @param  array{type: string, id: string|null, label: string|null, ip: string|null}  $actor
     */
    private function respondToClarifications(ClientFormInstance $instance, SubmissionRevision $revision, array $visible, array $actor): void
    {
        $open = ClarificationRequest::where('client_form_instance_id', $instance->id)->where('status', 'open')->get();
        foreach ($open as $request) {
            $value = $request->field_key ? data_get($visible, explode('.', $request->field_key)[0]) : null;
            ClarificationResponse::create([
                'clarification_request_id' => $request->id,
                'responder_type' => $actor['type'],
                'responder_id' => $actor['id'],
                'responder_label' => $actor['label'],
                'message' => 'Updated answer submitted.',
                'answer_value' => ['value' => $value, 'revision_number' => $revision->revision_number],
                'created_at' => now(),
            ]);
            $request->forceFill(['status' => 'responded', 'responded_at' => now()])->save();
        }
    }

    /**
     * @param  array<string, mixed>  $before
     * @param  array<string, mixed>  $after
     * @return array<int, string>
     */
    public function changedKeys(array $before, array $after): array
    {
        $keys = array_unique([...array_keys($before), ...array_keys($after)]);
        $changed = [];
        foreach ($keys as $key) {
            if (json_encode($before[$key] ?? null) !== json_encode($after[$key] ?? null)) {
                $changed[] = $key;
            }
        }

        return array_values($changed);
    }
}
