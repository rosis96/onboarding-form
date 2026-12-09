<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Exceptions\FormLockedException;
use App\Http\Controllers\Controller;
use App\Models\BlocklistEntry;
use App\Models\BlocklistImport;
use App\Models\CalendarConnection;
use App\Models\ClarificationRequest;
use App\Models\ClarificationResponse;
use App\Models\ClientFormInstance;
use App\Models\ClientFormSession;
use App\Models\ReplyScenarioTemplate;
use App\Models\UploadedFile;
use App\Services\AccessLinkService;
use App\Services\AuditLogger;
use App\Services\Blocklists\BlocklistNormalizer;
use App\Services\Blocklists\BlocklistService;
use App\Services\Calendar\CalendarService;
use App\Services\Files\FileService;
use App\Services\Forms\AnswerService;
use App\Services\Forms\FieldTypes;
use App\Services\Forms\FormSchema;
use App\Services\Forms\SubmissionService;
use App\Services\ReadinessService;
use App\Services\SettingsService;
use App\Support\SpreadsheetReader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Client-facing form API. Every route is authenticated by the form session cookie (ResolveFormSession)
 * and scoped to the single form instance and client bound to that session.
 */
class PublicFormController extends Controller
{
    public function __construct(
        private readonly AnswerService $answers,
        private readonly SubmissionService $submissions,
        private readonly FileService $files,
        private readonly SettingsService $settings,
        private readonly AuditLogger $audit,
    ) {}

    private function session(Request $request): ClientFormSession
    {
        return $request->attributes->get('form_session');
    }

    private function instance(Request $request): ClientFormInstance
    {
        return $this->session($request)->formInstance->loadMissing('client', 'templateVersion', 'submission');
    }

    /**
     * @return array{type: string, id: string, label: string, ip: string|null}
     */
    private function actor(Request $request): array
    {
        $client = $this->instance($request)->client;

        return ['type' => 'client', 'id' => $this->session($request)->id, 'label' => $client->primary_contact_name ?: 'Client contact', 'ip' => $request->ip()];
    }

    public function show(Request $request, string $form): JsonResponse
    {
        $instance = $this->instance($request);
        $client = $instance->client;
        $submission = $this->answers->submissionFor($instance);
        $schema = $instance->templateVersion->schema ?? [];
        $data = $submission->data ?? [];

        $fileIds = [];
        array_walk_recursive($data, function ($value) use (&$fileIds) {
            if (is_string($value) && preg_match('/^[0-9A-HJKMNP-TV-Z]{26}$/', $value)) {
                $fileIds[] = $value;
            }
        });
        $files = UploadedFile::where('client_id', $client->id)->whereIn('id', array_unique($fileIds))->get()
            ->mapWithKeys(fn (UploadedFile $f) => [$f->id => $this->presentFile($f)]);

        $clarifications = $instance->clarificationRequests()->whereIn('status', ['open', 'responded'])->with('responses')->oldest()->get()
            ->map(fn (ClarificationRequest $c) => [
                'id' => $c->id,
                'field_key' => $c->field_key,
                'section_key' => $c->section_key,
                'field_label' => $c->field_label,
                'message' => $c->message,
                'status' => $c->status,
                'created_at' => $c->created_at?->toIso8601String(),
                'responses' => $c->responses->map(fn ($r) => ['message' => $r->message, 'from' => $r->responder_type === 'client' ? 'you' : 'team', 'created_at' => $r->created_at?->toIso8601String()]),
            ]);

        return response()->json(['data' => [
            'id' => $instance->id,
            'kind' => $instance->kind,
            'status' => $instance->status,
            'progress' => $instance->progress,
            'editable' => $instance->editability(),
            'last_section_key' => $instance->last_section_key,
            'submitted_at' => $instance->submitted_at?->toIso8601String(),
            'company_name' => $client->company_name,
            'contact_name' => $client->primary_contact_name,
            'branding' => $this->settings->branding(),
            'schema' => $schema,
            'answers' => $data,
            'lock_version' => $submission->lock_version,
            'saved_at' => $submission->last_saved_at?->toIso8601String(),
            'files' => $files,
            'clarifications' => $clarifications,
            'scenario_templates' => ReplyScenarioTemplate::where('is_active', true)->orderBy('position')
                ->get(['id', 'key', 'kind', 'title', 'example_message', 'default_handling_method', 'guidance', 'is_essential', 'enforces_suppression']),
            'next_form_url' => $this->nextFormUrl($instance),
            'autosave_seconds' => 2,
        ]]);
    }

    private function nextFormUrl(ClientFormInstance $instance): ?string
    {
        if ($instance->kind !== 'onboarding' || in_array($instance->status, ['not_started', 'in_progress'], true)) {
            return null;
        }
        $client = $instance->client;
        if (! $client->setting('show_infrastructure_after_onboarding', true)) {
            return null;
        }
        $link = $client->accessLinks()->where('kind', 'infrastructure')->where('status', 'active')->latest()->first();
        $infra = $client->infrastructureForm;
        if (! $link || ! $link->isUsable() || ! $infra || ! $infra->is_enabled || in_array($infra->status, ['submitted', 'approved'], true)) {
            return null;
        }

        return app(AccessLinkService::class)->url('infrastructure', (string) $link->token_encrypted);
    }

    public function progress(Request $request, string $form): JsonResponse
    {
        $instance = $this->instance($request);
        $submission = $instance->submission;

        return response()->json(['data' => [
            'status' => $instance->status,
            'progress' => $instance->progress,
            'lock_version' => $submission?->lock_version ?? 0,
            'saved_at' => $submission?->last_saved_at?->toIso8601String(),
        ]]);
    }

    public function patch(Request $request, string $form): JsonResponse
    {
        $data = $request->validate([
            'answers' => ['required', 'array', 'max:200'],
            'base_version' => ['required', 'integer', 'min:0'],
            'mutation_id' => ['nullable', 'string', 'max:64'],
            'last_section_key' => ['nullable', 'string', 'max:100'],
        ]);
        if (strlen((string) json_encode($data['answers'])) > 2_000_000) {
            throw ValidationException::withMessages(['answers' => 'This change is too large to save at once.']);
        }

        $result = $this->answers->patch($this->instance($request), $data['answers'], $data['base_version'], $data['mutation_id'] ?? null, $data['last_section_key'] ?? null);

        return response()->json(['data' => $result]);
    }

    public function validateForm(Request $request, string $form): JsonResponse
    {
        return response()->json(['data' => $this->submissions->check($this->instance($request)->refresh())]);
    }

    public function submit(Request $request, string $form): JsonResponse
    {
        $data = $request->validate(['lock_version' => ['nullable', 'integer', 'min:0']]);
        $instance = $this->instance($request);
        $revision = $this->submissions->submit($instance, $this->actor($request), $data['lock_version'] ?? null);
        $instance->refresh();

        return response()->json(['data' => [
            'status' => $instance->status,
            'revision_number' => $revision->revision_number,
            'submitted_at' => $instance->submitted_at?->toIso8601String(),
            'next_form_url' => $this->nextFormUrl($instance),
            'confirmation' => [
                'title' => $instance->templateVersion->schema['settings']['confirmation_title'] ?? 'Thank you',
                'message' => $instance->templateVersion->schema['settings']['confirmation_message'] ?? 'We have received your information. Our team will review it and contact you if anything needs clarification.',
            ],
        ]]);
    }

    public function replyClarification(Request $request, string $form, ClarificationRequest $clarification): JsonResponse
    {
        $instance = $this->instance($request);
        abort_unless($clarification->client_form_instance_id === $instance->id, 404);
        abort_if($clarification->status === 'resolved' || $clarification->status === 'cancelled', 422, 'This request has already been closed.');
        $data = $request->validate(['message' => ['required', 'string', 'max:5000']]);

        $response = ClarificationResponse::create([
            'clarification_request_id' => $clarification->id,
            'responder_type' => 'client',
            'responder_id' => $this->session($request)->id,
            'responder_label' => $this->actor($request)['label'],
            'message' => strip_tags($data['message']),
            'created_at' => now(),
        ]);
        $this->audit->client($this->session($request), 'clarification.client_commented', $clarification);

        return response()->json(['data' => ['message' => $response->message, 'from' => 'you', 'created_at' => $response->created_at?->toIso8601String()]], 201);
    }

    // ----- Files -----

    /**
     * @return array<string, mixed>
     */
    private function presentFile(UploadedFile $file): array
    {
        $presented = $this->files->present($file);
        unset($presented['metadata']);

        return $presented;
    }

    public function uploadFile(Request $request, string $form): JsonResponse
    {
        $instance = $this->instance($request);
        $data = $request->validate(['file' => ['required', 'file'], 'field_key' => ['required', 'string', 'max:200']]);
        $schema = new FormSchema($instance->templateVersion->schema ?? []);
        $field = $this->fileField($schema, $data['field_key']);
        $this->answers->assertEditable($instance, $schema, [explode('.', $data['field_key'])[0]]);

        $validation = $field['validation'] ?? [];
        $category = match (true) {
            $field['type'] === 'image' => str_contains($data['field_key'], 'logo') ? 'logo' : 'sender_photo',
            $field['type'] === 'csv_upload' => 'lead_list',
            default => $field['settings']['category'] ?? 'business_document',
        };
        $file = $this->files->store(
            $request->file('file'),
            $instance->client,
            in_array($category, FileService::CATEGORIES, true) ? $category : 'general',
            'client',
            $this->session($request)->id,
            $instance->id,
            $data['field_key'],
            ! empty($validation['accept']) ? $validation['accept'] : ($field['type'] === 'image' ? ['jpg', 'jpeg', 'png', 'webp'] : null),
            isset($validation['max_size_mb']) ? (int) $validation['max_size_mb'] : null,
        );
        $this->audit->client($this->session($request), 'file.uploaded', $file, ['field' => $data['field_key']]);

        return response()->json(['data' => $this->presentFile($file)], 201);
    }

    /**
     * Resolve a (possibly nested "group.child") file field definition.
     *
     * @return array<string, mixed>
     */
    private function fileField(FormSchema $schema, string $path): array
    {
        $parts = explode('.', $path);
        $field = $schema->field($parts[0]);
        if ($field && count($parts) > 1) {
            $field = collect($field['fields'] ?? [])->firstWhere('key', end($parts));
        }
        if (! $field || ! in_array($field['type'] ?? null, FieldTypes::FILE, true)) {
            throw ValidationException::withMessages(['field_key' => 'This question does not accept files.']);
        }

        return $field;
    }

    private function ownedFile(Request $request, string $fileId): UploadedFile
    {
        $instance = $this->instance($request);

        return UploadedFile::where('client_id', $instance->client_id)->where('form_instance_id', $instance->id)->findOrFail($fileId);
    }

    public function fileUrl(Request $request, string $form, string $file): JsonResponse
    {
        $model = $this->ownedFile($request, $file);
        abort_if($model->status === 'quarantined', 423, 'This file is quarantined.');

        return response()->json(['data' => ['url' => $this->files->temporaryUrl($model, $request->boolean('inline'))]]);
    }

    public function deleteFile(Request $request, string $form, string $file): JsonResponse
    {
        $instance = $this->instance($request);
        $model = $this->ownedFile($request, $file);
        abort_unless($model->uploaded_by_type === 'client', 403, 'Only files you uploaded can be removed here.');
        $schema = new FormSchema($instance->templateVersion->schema ?? []);
        $this->answers->assertEditable($instance, $schema, [explode('.', (string) $model->field_key)[0]]);

        // Files that are part of a submitted revision are kept for the record; they are only detached.
        $inRevision = $instance->submission?->revisions()->where('data', 'like', '%'.$model->id.'%')->exists();
        if (! $inRevision) {
            $model->delete();
        }
        $this->audit->client($this->session($request), 'file.removed', $model, ['field' => $model->field_key]);

        return response()->json(['data' => ['ok' => true]]);
    }

    /**
     * Parse an uploaded CSV/XLSX into rows mapped to a repeatable group (e.g. example companies).
     */
    public function parseCsv(Request $request, string $form, SpreadsheetReader $reader): JsonResponse
    {
        $instance = $this->instance($request);
        $data = $request->validate(['file_id' => ['required', 'string'], 'field_key' => ['required', 'string', 'max:100']]);
        $schema = new FormSchema($instance->templateVersion->schema ?? []);
        $field = $schema->field($data['field_key']);
        abort_unless($field && $field['type'] === 'csv_upload', 422, 'This question does not accept spreadsheet imports.');
        $file = $this->ownedFile($request, $data['file_id']);
        abort_unless(in_array($file->extension, ['csv', 'xlsx', 'txt'], true) && $file->status !== 'quarantined', 422, 'Upload a CSV or XLSX file.');

        $local = tempnam(sys_get_temp_dir(), 'rccsv');
        file_put_contents($local, Storage::disk($file->disk)->get($file->path));
        $map = $field['settings']['column_map'] ?? [];
        $target = $field['settings']['target_group'] ?? null;
        $targetField = $target ? $schema->field($target) : null;
        $max = (int) ($targetField['validation']['max_items'] ?? 200);

        try {
            [$headers] = $reader->inspect($local, $file->extension, 1);
            $normalizedHeaders = array_map(fn ($h) => str((string) $h)->lower()->snake()->value(), $headers);
            $rows = [];
            $skipped = 0;
            foreach ($reader->rows($local, $file->extension, true) as $row) {
                $item = [];
                foreach ($map as $column => $childKey) {
                    $index = array_search($column, $normalizedHeaders, true);
                    if ($index !== false && isset($row[$index]) && trim((string) $row[$index]) !== '') {
                        $item[$childKey] = mb_substr(strip_tags(trim((string) $row[$index])), 0, 1000);
                    }
                }
                if ($item === []) {
                    $skipped++;

                    continue;
                }
                $item['_id'] = (string) str()->ulid();
                $rows[] = $item;
                if (count($rows) >= $max) {
                    break;
                }
            }
        } finally {
            @unlink($local);
        }

        return response()->json(['data' => ['target_group' => $target, 'items' => $rows, 'skipped' => $skipped, 'truncated' => count($rows) >= $max, 'headers' => $headers]]);
    }

    // ----- Blocklist (client-facing) -----

    private function assertBlocklistEditable(Request $request): ClientFormInstance
    {
        $instance = $this->instance($request);
        $schema = new FormSchema($instance->templateVersion->schema ?? []);
        $field = collect($schema->fields())->first(fn ($f) => $f['type'] === 'blocklist');
        if (! $field) {
            throw new FormLockedException('This form does not include a blocklist.');
        }
        $this->answers->assertEditable($instance, $schema, [$field['key']]);

        return $instance;
    }

    public function blocklist(Request $request, string $form): JsonResponse
    {
        $instance = $this->instance($request);
        $query = BlocklistEntry::where('client_id', $instance->client_id);
        if ($search = $request->string('search')->trim()->value()) {
            $query->where('normalized_value', 'like', '%'.mb_strtolower($search).'%');
        }
        if ($request->filled('category')) {
            $query->where('category', $request->string('category'));
        }
        $page = $query->latest()->paginate(min(100, $request->integer('per_page', 25)), ['id', 'entry_type', 'original_value', 'normalized_value', 'category', 'notes', 'added_by_type', 'is_protected', 'created_at']);
        $base = BlocklistEntry::where('client_id', $instance->client_id);

        return response()->json([
            'data' => collect($page->items())->map(fn ($e) => $e->toArray() + ['can_remove' => $e->added_by_type === 'client' && ! $e->is_protected]),
            'meta' => [
                'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'counts' => (clone $base)->selectRaw('category, count(*) as total')->groupBy('category')->pluck('total', 'category'),
                'categories' => BlocklistNormalizer::CATEGORIES,
                'types' => BlocklistNormalizer::TYPES,
                'confirmed_at' => $instance->client->setting('blocklist_confirmed_at'),
            ],
        ]);
    }

    public function blocklistAdd(Request $request, string $form, BlocklistService $blocklists): JsonResponse
    {
        $instance = $this->assertBlocklistEditable($request);
        $data = $request->validate([
            'value' => ['required', 'string', 'max:1000'],
            'entry_type' => ['nullable', Rule::in(['auto', ...BlocklistNormalizer::TYPES])],
            'category' => ['required', Rule::in(array_keys(BlocklistNormalizer::CATEGORIES))],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $entry = $blocklists->addManual($instance->client, $data['value'], $data['entry_type'] ?? null, $data['category'], $data['notes'] ?? null, $this->actor($request));

        return response()->json(['data' => $entry], 201);
    }

    public function blocklistUpload(Request $request, string $form, BlocklistService $blocklists): JsonResponse
    {
        $instance = $this->assertBlocklistEditable($request);
        $request->validate(['file' => ['required', 'file']]);
        $file = $this->files->store($request->file('file'), $instance->client, 'blocklist', 'client', $this->session($request)->id, $instance->id, 'blocklist', ['csv', 'xlsx', 'txt']);

        return response()->json(['data' => $blocklists->startFileImport($instance->client, $file, $this->actor($request))], 201);
    }

    public function blocklistPreview(Request $request, string $form, BlocklistService $blocklists): JsonResponse
    {
        $instance = $this->assertBlocklistEditable($request);
        $data = $request->validate([
            'import_id' => ['nullable', 'string'],
            'text' => ['nullable', 'string', 'max:2000000'],
            'mapping' => ['nullable', 'array'],
            'default_category' => ['nullable', Rule::in(array_keys(BlocklistNormalizer::CATEGORIES))],
        ]);
        $import = ! empty($data['import_id'])
            ? BlocklistImport::where('client_id', $instance->client_id)->findOrFail($data['import_id'])
            : $blocklists->startPasteImport($instance->client, (string) ($data['text'] ?? ''), $this->actor($request));

        return response()->json(['data' => $blocklists->preview($import, $data['mapping'] ?? ['columns' => [['column' => 0, 'type' => 'auto']]], $data['default_category'] ?? 'other', false)]);
    }

    public function blocklistConfirm(Request $request, string $form, BlocklistService $blocklists): JsonResponse
    {
        $instance = $this->assertBlocklistEditable($request);
        $request->validate(['import_id' => ['required', 'string']]);
        $import = BlocklistImport::where('client_id', $instance->client_id)->findOrFail($request->string('import_id'));
        $import = $blocklists->confirm($import, $this->actor($request));
        app(ReadinessService::class)->recalculate($instance->client);

        return response()->json(['data' => ['import' => $blocklists->presentImport($import), 'summary' => $blocklists->summary($import)]]);
    }

    public function blocklistDelete(Request $request, string $form, BlocklistService $blocklists): JsonResponse
    {
        $instance = $this->assertBlocklistEditable($request);
        $data = $request->validate(['ids' => ['required', 'array', 'max:1000'], 'ids.*' => ['string']]);

        return response()->json(['data' => $blocklists->delete($instance->client, $data['ids'], $this->actor($request), false)]);
    }

    public function blocklistConfirmComplete(Request $request, string $form): JsonResponse
    {
        $instance = $this->assertBlocklistEditable($request);
        $instance->client->putSetting('blocklist_confirmed_at', now()->toIso8601String());
        $this->audit->client($this->session($request), 'blocklist.confirmed_by_client', $instance->client);
        app(ReadinessService::class)->recalculate($instance->client);

        return response()->json(['data' => ['confirmed_at' => $instance->client->setting('blocklist_confirmed_at')]]);
    }

    // ----- Calendars (client-facing; credentials never leave the server) -----

    public function calendars(Request $request, string $form, CalendarService $calendars): JsonResponse
    {
        $instance = $this->instance($request);

        return response()->json([
            'data' => CalendarConnection::where('client_id', $instance->client_id)->where('status', '!=', 'disconnected')->orderBy('priority')->get()
                ->map(fn ($c) => $calendars->present($c, false) + ['can_remove' => $c->created_by_type === 'client']),
            'meta' => ['providers' => $calendars->availability()],
        ]);
    }

    public function calendarCreate(Request $request, string $form, CalendarService $calendars): JsonResponse
    {
        $instance = $this->instance($request);
        $data = $request->validate([
            'provider' => ['required', Rule::in(CalendarService::PROVIDERS)],
            'display_name' => ['nullable', 'string', 'max:255'],
            'account_owner' => ['nullable', 'string', 'max:255'],
            'booking_url' => ['nullable', 'required_if:provider,manual', 'url:https', 'max:1000'],
        ]);
        $connection = $calendars->create($instance->client, $data['provider'], $data, $this->actor($request));

        return response()->json(['data' => $calendars->present($connection, false) + ['can_remove' => true]], 201);
    }

    private function clientCalendar(Request $request, string $id): CalendarConnection
    {
        return CalendarConnection::where('client_id', $this->instance($request)->client_id)->findOrFail($id);
    }

    public function calendarConnect(Request $request, string $form, string $connection, CalendarService $calendars): JsonResponse
    {
        $model = $this->clientCalendar($request, $connection);

        return response()->json(['data' => ['authorization_url' => $calendars->startOAuth($model, "/forms/session/{$form}")]]);
    }

    public function calendarToken(Request $request, string $form, string $connection, CalendarService $calendars): JsonResponse
    {
        $model = $this->clientCalendar($request, $connection);
        $data = $request->validate(['token' => ['required', 'string', 'min:20', 'max:4000']]);
        $result = $calendars->storePersonalToken($model, $data['token'], $this->actor($request));

        return response()->json(['data' => $calendars->present($model->refresh(), false), 'result' => $result], $result['ok'] ? 200 : 422);
    }

    public function calendarTest(Request $request, string $form, string $connection, CalendarService $calendars): JsonResponse
    {
        $model = $this->clientCalendar($request, $connection);
        $result = $calendars->test($model, $this->actor($request));

        return response()->json(['data' => $calendars->present($model->refresh(), false), 'result' => $result]);
    }

    public function calendarDelete(Request $request, string $form, string $connection, CalendarService $calendars): JsonResponse
    {
        $model = $this->clientCalendar($request, $connection);
        abort_unless($model->created_by_type === 'client', 403, 'This calendar was added by our team. Ask your account manager to remove it.');
        $calendars->disconnect($model, $this->actor($request));
        $model->delete();

        return response()->json(['data' => ['ok' => true]]);
    }
}
