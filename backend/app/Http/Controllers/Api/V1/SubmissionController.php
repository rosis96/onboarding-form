<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ClarificationRequest;
use App\Models\ClarificationResponse;
use App\Models\Client;
use App\Models\ClientFormInstance;
use App\Models\FormSubmission;
use App\Models\ReplyScenarioTemplate;
use App\Models\SubmissionRevision;
use App\Models\UploadedFile;
use App\Services\Files\FileService;
use App\Services\Forms\FormSchema;
use App\Services\ReviewService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class SubmissionController extends Controller
{
    public function __construct(private readonly ReviewService $reviews, private readonly FileService $files) {}

    private function authorizeReview(Client $client, string $permission = 'submissions.review'): void
    {
        Gate::authorize('client-permission', [$client, $permission]);
    }

    /**
     * Cross-client submissions queue.
     */
    public function index(Request $request): JsonResponse
    {
        $request->validate(['status' => ['nullable', 'array'], 'kind' => ['nullable', Rule::in(['onboarding', 'infrastructure'])]]);
        $clientIds = Client::visibleTo($request->user())->select('id');

        $query = ClientFormInstance::query()
            ->whereIn('client_id', $clientIds)
            ->with(['client:id,company_name,reference,account_manager_id', 'client.accountManager:id,name', 'submission:id,client_form_instance_id,current_revision_number,last_saved_at'])
            ->withCount(['clarificationRequests as open_clarifications_count' => fn ($q) => $q->where('status', 'open'),
                'clarificationRequests as responded_clarifications_count' => fn ($q) => $q->where('status', 'responded')]);

        $query->whereIn('status', $request->input('status', ['submitted', 'changes_requested']));
        if ($request->filled('kind')) {
            $query->where('kind', $request->string('kind'));
        }
        if ($search = $request->string('search')->trim()->value()) {
            $query->whereHas('client', fn ($q) => $q->where('company_name', 'like', "%{$search}%"));
        }
        $page = $query->orderByDesc('submitted_at')->paginate(min(100, $request->integer('per_page', 25)));

        return response()->json([
            'data' => collect($page->items())->map(fn (ClientFormInstance $i) => [
                'id' => $i->id,
                'submission_id' => $i->submission?->id,
                'kind' => $i->kind,
                'status' => $i->status,
                'progress' => $i->progress,
                'submitted_at' => $i->submitted_at?->toIso8601String(),
                'revision_number' => $i->submission?->current_revision_number,
                'open_clarifications' => $i->open_clarifications_count,
                'responded_clarifications' => $i->responded_clarifications_count,
                'client' => ['id' => $i->client->id, 'company_name' => $i->client->company_name, 'reference' => $i->client->reference, 'account_manager' => $i->client->accountManager?->name],
            ]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /**
     * Full admin view of one client form: schema, answers, revisions, reviews and clarifications.
     */
    public function show(Request $request, Client $client, string $kind): JsonResponse
    {
        Gate::authorize('client-permission', [$client, 'submissions.view']);
        $instance = $client->formInstances()->where('kind', $kind)->with('templateVersion', 'template:id,name', 'submission')->firstOrFail();
        $submission = $instance->submission;
        $schema = $instance->templateVersion->schema ?? [];
        $formSchema = new FormSchema($schema);
        $data = $submission?->data ?? [];
        $latest = $submission?->revisions()->first();

        $fileIds = [];
        array_walk_recursive($data, function ($value) use (&$fileIds) {
            if (is_string($value) && preg_match('/^[0-9A-HJKMNP-TV-Z]{26}$/', $value)) {
                $fileIds[] = $value;
            }
        });
        $files = UploadedFile::where('client_id', $client->id)->whereIn('id', array_unique($fileIds))->get()
            ->mapWithKeys(fn ($f) => [$f->id => $this->files->present($f)]);

        return response()->json(['data' => [
            'instance' => [
                'id' => $instance->id, 'kind' => $instance->kind, 'status' => $instance->status, 'progress' => $instance->progress,
                'editable_scope' => $instance->editable_scope, 'submitted_at' => $instance->submitted_at?->toIso8601String(),
                'approved_at' => $instance->approved_at?->toIso8601String(), 'is_enabled' => $instance->is_enabled,
                'template' => ['id' => $instance->template->id, 'name' => $instance->template->name],
                'version' => ['id' => $instance->templateVersion->id, 'number' => $instance->templateVersion->version_number, 'client_override' => $instance->templateVersion->client_id !== null],
            ],
            'submission_id' => $submission?->id,
            'schema' => $schema,
            'draft_answers' => $data,
            'lock_version' => $submission?->lock_version,
            'latest_revision' => $latest ? ['id' => $latest->id, 'number' => $latest->revision_number, 'data' => $latest->data, 'changed_keys' => $latest->changed_keys, 'created_at' => $latest->created_at?->toIso8601String()] : null,
            'revisions' => $submission ? $submission->revisions()->get(['id', 'revision_number', 'reason', 'changed_keys', 'submitted_by_type', 'submitted_by_label', 'created_at']) : [],
            'completion' => $formSchema->completion($data),
            'section_reviews' => $instance->sectionReviews()->with('reviewer:id,name')->get(),
            'clarifications' => $instance->clarificationRequests()->with('responses', 'requester:id,name', 'resolver:id,name')->latest()->get(),
            'files' => $files,
            'scenario_templates' => ReplyScenarioTemplate::where('is_active', true)->orderBy('position')->get(),
        ]]);
    }

    public function revision(Client $client, string $kind, SubmissionRevision $revision): JsonResponse
    {
        Gate::authorize('client-permission', [$client, 'submissions.view']);
        abort_unless($revision->client_id === $client->id, 404);

        return response()->json(['data' => [
            'id' => $revision->id,
            'revision_number' => $revision->revision_number,
            'reason' => $revision->reason,
            'data' => $revision->data,
            'changed_keys' => $revision->changed_keys,
            'schema' => $revision->templateVersion?->schema,
            'submitted_by_label' => $revision->submitted_by_label,
            'created_at' => $revision->created_at?->toIso8601String(),
        ]]);
    }

    public function compare(Request $request, Client $client, string $kind): JsonResponse
    {
        Gate::authorize('client-permission', [$client, 'submissions.view']);
        $data = $request->validate(['from' => ['required', 'string'], 'to' => ['required', 'string']]);
        $from = SubmissionRevision::where('client_id', $client->id)->findOrFail($data['from']);
        $to = SubmissionRevision::where('client_id', $client->id)->findOrFail($data['to']);
        $schema = new FormSchema($to->templateVersion?->schema ?? []);

        return response()->json(['data' => [
            'from' => ['id' => $from->id, 'number' => $from->revision_number],
            'to' => ['id' => $to->id, 'number' => $to->revision_number],
            'changes' => $this->reviews->diff($schema, $from->data, $to->data),
        ]]);
    }

    private function instanceFor(FormSubmission $submission): ClientFormInstance
    {
        return $submission->instance()->with('client', 'templateVersion')->firstOrFail();
    }

    public function review(Request $request, FormSubmission $submission): JsonResponse
    {
        $instance = $this->instanceFor($submission);
        $this->authorizeReview($instance->client);
        $data = $request->validate([
            'section_key' => ['required', 'string', 'max:100'],
            'status' => ['required', Rule::in(['pending', 'reviewed', 'approved', 'flagged'])],
            'comment' => ['nullable', 'string', 'max:5000'],
        ]);
        if ($data['status'] === 'approved') {
            $this->authorizeReview($instance->client, 'submissions.approve');
        }

        return response()->json(['data' => $this->reviews->reviewSection($instance, $data['section_key'], $data['status'], $data['comment'] ?? null, $request->user())->load('reviewer:id,name')]);
    }

    public function approve(Request $request, FormSubmission $submission): JsonResponse
    {
        $instance = $this->instanceFor($submission);
        $this->authorizeReview($instance->client, 'submissions.approve');
        $instance = $this->reviews->approve($instance, $request->user());

        return response()->json(['data' => ['status' => $instance->status, 'approved_at' => $instance->approved_at?->toIso8601String()]]);
    }

    public function reopen(Request $request, FormSubmission $submission): JsonResponse
    {
        $instance = $this->instanceFor($submission);
        $this->authorizeReview($instance->client);
        $data = $request->validate([
            'mode' => ['required', Rule::in(['all', 'partial'])],
            'sections' => ['array'], 'sections.*' => ['string', 'max:100'],
            'fields' => ['array'], 'fields.*' => ['string', 'max:100'],
            'message' => ['nullable', 'string', 'max:5000'],
        ]);
        $instance = $this->reviews->reopen($instance, $data['mode'], $data['sections'] ?? [], $data['fields'] ?? [], $request->user(), $data['message'] ?? null);

        return response()->json(['data' => ['status' => $instance->status, 'editable_scope' => $instance->editable_scope]]);
    }

    public function requestClarifications(Request $request, FormSubmission $submission): JsonResponse
    {
        $instance = $this->instanceFor($submission);
        $this->authorizeReview($instance->client);
        $data = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:50'],
            'items.*.field_key' => ['nullable', 'string', 'max:200'],
            'items.*.section_key' => ['nullable', 'string', 'max:100'],
            'items.*.message' => ['required', 'string', 'max:5000'],
            'notify' => ['sometimes', 'boolean'],
        ]);
        $created = $this->reviews->requestClarifications($instance, $data['items'], $request->user(), $request->boolean('notify', true));

        return response()->json(['data' => $created], 201);
    }

    public function clarifications(Client $client): JsonResponse
    {
        Gate::authorize('client-permission', [$client, 'submissions.view']);

        return response()->json(['data' => ClarificationRequest::where('client_id', $client->id)->with('responses', 'requester:id,name', 'resolver:id,name', 'formInstance:id,kind')->latest()->get()]);
    }

    public function resolve(Request $request, ClarificationRequest $clarification): JsonResponse
    {
        $this->authorizeReview($clarification->client);
        $data = $request->validate(['note' => ['nullable', 'string', 'max:5000']]);

        return response()->json(['data' => $this->reviews->resolve($clarification, $request->user(), $data['note'] ?? null)->load('responses')]);
    }

    public function cancel(Request $request, ClarificationRequest $clarification): JsonResponse
    {
        $this->authorizeReview($clarification->client);

        return response()->json(['data' => $this->reviews->cancel($clarification, $request->user())]);
    }

    public function comment(Request $request, ClarificationRequest $clarification): JsonResponse
    {
        $this->authorizeReview($clarification->client);
        $data = $request->validate(['message' => ['required', 'string', 'max:5000']]);
        $response = ClarificationResponse::create([
            'clarification_request_id' => $clarification->id,
            'responder_type' => 'user',
            'responder_id' => $request->user()->id,
            'responder_label' => $request->user()->name,
            'message' => $data['message'],
            'created_at' => now(),
        ]);

        return response()->json(['data' => $response], 201);
    }
}
