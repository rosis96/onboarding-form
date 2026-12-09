<?php

namespace App\Services\Forms;

use App\Exceptions\ConflictException;
use App\Exceptions\FormLockedException;
use App\Models\ClientFormInstance;
use App\Models\FormAnswer;
use App\Models\FormRepeatableGroup;
use App\Models\FormSubmission;
use App\Services\ClientStatusService;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Applies auto-save patches to a client's working draft with optimistic concurrency control.
 */
class AnswerService
{
    public function __construct(
        private readonly FormValidator $validator,
        private readonly ClientStatusService $statuses,
    ) {}

    public function schemaFor(ClientFormInstance $instance): FormSchema
    {
        return new FormSchema($instance->templateVersion->schema ?? []);
    }

    public function submissionFor(ClientFormInstance $instance): FormSubmission
    {
        return $instance->submission ?? $instance->submission()->create([
            'client_id' => $instance->client_id,
            'data' => [],
            'lock_version' => 0,
        ]);
    }

    /**
     * @param  array<string, mixed>  $patch  Top-level field key => new value (null clears).
     * @return array{lock_version: int, saved_at: string, progress: int, status: string, replayed: bool}
     */
    public function patch(ClientFormInstance $instance, array $patch, int $baseVersion, ?string $mutationId = null, ?string $lastSectionKey = null): array
    {
        $schema = $this->schemaFor($instance);
        $this->assertEditable($instance, $schema, array_keys($patch));

        return DB::transaction(function () use ($instance, $schema, $patch, $baseVersion, $mutationId, $lastSectionKey) {
            $submission = $this->submissionFor($instance);
            /** @var FormSubmission $submission */
            $submission = FormSubmission::whereKey($submission->id)->lockForUpdate()->firstOrFail();

            // Idempotent retry: the same mutation was already applied.
            if ($mutationId !== null && $submission->last_mutation_id === $mutationId) {
                return $this->result($instance, $submission, true);
            }

            if ($baseVersion !== $submission->lock_version) {
                throw new ConflictException(
                    'This form was updated in another window or device. Reload to see the latest answers.',
                    ['server_version' => $submission->lock_version],
                );
            }

            $fields = $schema->fields();
            $unknown = array_diff(array_keys($patch), array_keys($fields));
            if ($unknown !== []) {
                throw ValidationException::withMessages(['answers' => 'Unknown fields: '.implode(', ', $unknown)]);
            }
            foreach ($patch as $key => $value) {
                if (! FieldTypes::holdsValue($fields[$key]['type'])) {
                    unset($patch[$key]);
                }
            }

            $data = array_merge($submission->data ?? [], $patch);
            foreach ($patch as $key => $value) {
                if ($value === null) {
                    unset($data[$key]);
                }
            }

            $errors = $this->validator->validate($schema, $data, false, array_keys($patch));
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }

            $submission->forceFill([
                'data' => $data,
                'lock_version' => $submission->lock_version + 1,
                'last_mutation_id' => $mutationId,
                'last_saved_at' => now(),
            ])->save();

            $this->persistAnswerRows($submission, $schema, $patch);

            $completion = $schema->completion($data);
            $instance->forceFill([
                'progress' => $completion['percent'],
                'last_section_key' => $lastSectionKey ?? $instance->last_section_key,
                'started_at' => $instance->started_at ?? now(),
                'status' => $instance->status === 'not_started' ? 'in_progress' : $instance->status,
            ])->save();

            $this->statuses->refresh($instance->client);

            return $this->result($instance, $submission, false);
        });
    }

    /**
     * @param  array<int, string>  $keys
     */
    public function assertEditable(ClientFormInstance $instance, FormSchema $schema, array $keys): void
    {
        if (! $instance->is_enabled) {
            throw new FormLockedException('This form is currently disabled.');
        }

        $scope = $instance->editability();
        if ($scope['mode'] === 'all') {
            return;
        }
        if ($scope['mode'] === 'none') {
            throw new FormLockedException('This form has been submitted and is locked for review.');
        }

        foreach ($keys as $key) {
            $section = $schema->field($key)['section_key'] ?? null;
            if (! in_array($key, $scope['fields'], true) && ! in_array($section, $scope['sections'], true)) {
                throw new FormLockedException('Only the questions that need clarification can be changed right now.');
            }
        }
    }

    /**
     * Mirror changed answers into form_answers / form_repeatable_groups for querying.
     *
     * @param  array<string, mixed>  $patch
     */
    private function persistAnswerRows(FormSubmission $submission, FormSchema $schema, array $patch): void
    {
        foreach ($patch as $key => $value) {
            $field = $schema->field($key);
            if ($value === null) {
                FormAnswer::where('form_submission_id', $submission->id)->where('field_key', $key)->delete();
                FormRepeatableGroup::where('form_submission_id', $submission->id)->where('field_key', $key)->delete();

                continue;
            }

            FormAnswer::updateOrCreate(
                ['form_submission_id' => $submission->id, 'field_key' => $key],
                ['client_id' => $submission->client_id, 'field_uid' => $field['uid'] ?? null, 'section_key' => $field['section_key'] ?? null, 'value' => $value],
            );

            if (in_array($field['type'] ?? null, FieldTypes::GROUPS, true) && is_array($value)) {
                $uids = [];
                foreach (array_values($value) as $position => $item) {
                    if (! is_array($item) || empty($item['_id'])) {
                        continue;
                    }
                    $uids[] = $item['_id'];
                    FormRepeatableGroup::updateOrCreate(
                        ['form_submission_id' => $submission->id, 'field_key' => $key, 'item_uid' => $item['_id']],
                        ['client_id' => $submission->client_id, 'position' => $position, 'data' => $item],
                    );
                }
                FormRepeatableGroup::where('form_submission_id', $submission->id)->where('field_key', $key)
                    ->whereNotIn('item_uid', $uids === [] ? ['-'] : $uids)->delete();
            }
        }
    }

    /**
     * @return array{lock_version: int, saved_at: string, progress: int, status: string, replayed: bool}
     */
    private function result(ClientFormInstance $instance, FormSubmission $submission, bool $replayed): array
    {
        return [
            'lock_version' => $submission->lock_version,
            'saved_at' => ($submission->last_saved_at ?? now())->toIso8601String(),
            'progress' => $instance->progress,
            'status' => $instance->status,
            'replayed' => $replayed,
        ];
    }
}
