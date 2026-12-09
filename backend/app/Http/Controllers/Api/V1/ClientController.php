<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\ConflictException;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreClientRequest;
use App\Http\Requests\UpdateClientRequest;
use App\Http\Resources\ClientResource;
use App\Models\AuditLog;
use App\Models\Client;
use App\Models\User;
use App\Notifications\ClientFormInvitation;
use App\Services\AuditLogger;
use App\Services\ClientService;
use App\Services\ClientStatusService;
use App\Services\Forms\FormSchema;
use App\Services\NotificationDispatcher;
use App\Services\ReadinessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ClientController extends Controller
{
    private const SORTABLE = ['company_name', 'created_at', 'last_activity_at', 'onboarding_progress', 'infrastructure_progress', 'readiness_progress', 'status', 'reference'];

    public function __construct(
        private readonly ClientService $clients,
        private readonly ClientStatusService $statuses,
        private readonly ReadinessService $readiness,
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $request->validate([
            'sort' => ['nullable', Rule::in(self::SORTABLE)],
            'direction' => ['nullable', 'in:asc,desc'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'archived' => ['nullable', 'in:only,with,without'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ]);

        $query = Client::query()->visibleTo($request->user())->with('accountManager:id,name')
            ->withCount(['clarificationRequests as open_clarifications_count' => fn ($q) => $q->where('status', 'open')]);

        match ($request->input('archived', 'without')) {
            'only' => $query->onlyTrashed(),
            'with' => $query->withTrashed(),
            default => null,
        };

        if ($search = $request->string('search')->trim()->value()) {
            $query->where(fn ($q) => $q->where('company_name', 'like', "%{$search}%")
                ->orWhere('website', 'like', "%{$search}%")
                ->orWhere('reference', 'like', "%{$search}%")
                ->orWhere('primary_contact_name', 'like', "%{$search}%")
                ->orWhere('primary_contact_email', 'like', "%{$search}%"));
        }
        foreach (['status', 'onboarding_status', 'infrastructure_status', 'account_manager_id', 'industry'] as $filter) {
            if ($request->filled($filter)) {
                $query->whereIn($filter, (array) $request->input($filter));
            }
        }
        if ($request->filled('from')) {
            $query->where('created_at', '>=', $request->date('from')->startOfDay());
        }
        if ($request->filled('to')) {
            $query->where('created_at', '<=', $request->date('to')->endOfDay());
        }
        if ($request->boolean('needs_attention')) {
            $query->where(fn ($q) => $q->where('status', 'changes_requested')
                ->orWhereHas('clarificationRequests', fn ($c) => $c->where('status', 'responded'))
                ->orWhere('infrastructure_status', 'submitted')->orWhere('onboarding_status', 'submitted'));
        }

        $query->orderBy($request->input('sort', 'created_at'), $request->input('direction', 'desc'));

        return ClientResource::collection($query->paginate($request->integer('per_page', 25))->withQueryString());
    }

    public function store(StoreClientRequest $request): JsonResponse
    {
        $result = $this->clients->create($request->validated(), $request->user());
        $client = $result['client'];

        if ($request->boolean('send_onboarding_invitation') && $client->primary_contact_email) {
            app(NotificationDispatcher::class)->toEmail(
                $client->primary_contact_email,
                new ClientFormInvitation('onboarding', $result['links']['onboarding'], $client->company_name, $client->primary_contact_name),
                "invite:onboarding:{$client->id}:initial",
                $client,
            );
            $client->accessLinks()->where('kind', 'onboarding')->where('status', 'active')->update(['last_sent_at' => now()]);
        }

        return response()->json([
            'data' => new ClientResource($client->load('accountManager:id,name')),
            'links' => $result['links'],
        ], 201);
    }

    public function show(Request $request, Client $client): ClientResource
    {
        Gate::authorize('view-client', $client);

        return new ClientResource($client->load('accountManager:id,name', 'assignments.user:id,name,email'));
    }

    public function update(UpdateClientRequest $request, Client $client): ClientResource
    {
        $data = $request->validated();
        $user = $request->user();

        $expected = $request->input('updated_at');
        if (is_string($expected) && $client->updated_at && ! ClientRecordController::sameMoment($client->updated_at, $expected)) {
            throw new ConflictException('This client was changed by someone else. Reload to see the latest version.');
        }

        if (isset($data['status'])) {
            if (in_array($data['status'], ['archived'], true)) {
                abort(422, 'Use the archive action to archive a client.');
            }
            $this->statuses->setManual($client, $data['status'], $user, $data['status_note'] ?? null);
        }
        if (array_key_exists('show_infrastructure_after_onboarding', $data)) {
            $client->putSetting('show_infrastructure_after_onboarding', (bool) $data['show_infrastructure_after_onboarding']);
        }

        $attributes = collect($data)->except(['status', 'status_note', 'show_infrastructure_after_onboarding'])->all();
        $client->fill($attributes);
        $dirty = array_keys($client->getDirty());
        if ($dirty !== []) {
            // Admin edits are preserved over later form syncs.
            $client->overridden_fields = array_values(array_unique([...($client->overridden_fields ?? []), ...array_intersect($dirty, [
                'company_name', 'website', 'business_email', 'linkedin_url', 'industry', 'hq_country', 'hq_city', 'timezone', 'company_size', 'subsidiaries',
            ])]));
            $client->save();

            if (in_array('account_manager_id', $dirty, true) && $client->account_manager_id) {
                $client->assignments()->firstOrCreate(['user_id' => $client->account_manager_id, 'role' => 'account_manager']);
            }
            $this->audit->user($user, 'client.updated', $client, ['fields' => $dirty]);
        }

        $this->readiness->recalculate($client);

        return new ClientResource($client->refresh()->load('accountManager:id,name', 'assignments.user:id,name,email'));
    }

    public function destroy(Request $request, Client $client): JsonResponse
    {
        Gate::authorize('client-permission', [$client, 'clients.archive']);
        $this->clients->archive($client, $request->user());

        return response()->json(['data' => ['ok' => true]]);
    }

    public function restore(Request $request, string $client): ClientResource
    {
        $model = Client::onlyTrashed()->findOrFail($client);
        Gate::authorize('client-permission', [$model, 'clients.archive']);
        $this->clients->restore($model, $request->user());

        return new ClientResource($model->refresh());
    }

    public function bulkArchive(Request $request): JsonResponse
    {
        $data = $request->validate(['ids' => ['required', 'array', 'max:200'], 'ids.*' => ['string']]);
        $count = 0;
        foreach (Client::visibleTo($request->user())->whereIn('id', $data['ids'])->get() as $client) {
            if (Gate::allows('client-permission', [$client, 'clients.archive'])) {
                $this->clients->archive($client, $request->user());
                $count++;
            }
        }

        return response()->json(['data' => ['archived' => $count]]);
    }

    public function assign(Request $request, Client $client): ClientResource
    {
        Gate::authorize('update-client', $client);
        $data = $request->validate([
            'user_id' => ['required', 'exists:users,id'],
            'role' => ['required', 'in:account_manager,infrastructure,lead_research,copywriting,reply_handling,other'],
            'remove' => ['sometimes', 'boolean'],
        ]);

        if ($request->boolean('remove')) {
            $client->assignments()->where('user_id', $data['user_id'])->where('role', $data['role'])->delete();
        } else {
            $client->assignments()->firstOrCreate(['user_id' => $data['user_id'], 'role' => $data['role']]);
        }
        $this->audit->user($request->user(), $request->boolean('remove') ? 'client.unassigned' : 'client.assigned', $client, [
            'user' => User::find($data['user_id'])?->email, 'role' => $data['role'],
        ]);

        return new ClientResource($client->load('accountManager:id,name', 'assignments.user:id,name,email'));
    }

    public function overview(Request $request, Client $client): JsonResponse
    {
        Gate::authorize('view-client', $client);
        $user = $request->user();
        $can = fn (string $area) => Gate::allows('client-area', [$client, $area, 'view']);

        $client->load('formInstances', 'accountManager:id,name', 'assignments.user:id,name');
        $items = $client->readinessItems()->get();
        $summary = $this->readiness->summarize($items);
        $missing = [];
        foreach ($client->formInstances as $instance) {
            $schema = new FormSchema($instance->templateVersion->schema ?? []);
            $completion = $schema->completion($instance->submission?->data ?? []);
            $missing[$instance->kind] = array_slice($completion['missing'], 0, 15);
        }

        return response()->json(['data' => [
            'client' => new ClientResource($client),
            'forms' => $client->formInstances->map(fn ($i) => [
                'id' => $i->id, 'kind' => $i->kind, 'status' => $i->status, 'progress' => $i->progress,
                'submitted_at' => $i->submitted_at?->toIso8601String(), 'approved_at' => $i->approved_at?->toIso8601String(),
                'last_section_key' => $i->last_section_key, 'is_enabled' => $i->is_enabled,
            ]),
            'readiness' => $summary,
            'blocking_items' => $items->where('is_blocking', true)->whereNotIn('status', ['complete', 'not_applicable'])->values()->map(fn ($i) => ['key' => $i->key, 'label' => $i->label, 'department' => $i->department, 'detail' => $i->detail]),
            'missing_information' => $missing,
            'pending_clarifications' => $client->clarificationRequests()->whereIn('status', ['open', 'responded'])->count(),
            'counts' => [
                'contacts' => $can('contacts') ? $client->contacts()->count() : null,
                'active_senders' => $can('senders') ? $client->senderProfiles()->where('approval_status', 'approved')->count() : null,
                'senders' => $can('senders') ? $client->senderProfiles()->count() : null,
                'icps' => $can('icp') ? $client->icpProfiles()->count() : null,
                'services' => $can('services') ? $client->services()->count() : null,
                'approved_case_studies' => $can('case_studies') ? $client->caseStudies()->where('approval_status', 'approved')->count() : null,
                'case_studies' => $can('case_studies') ? $client->caseStudies()->count() : null,
                'blocklist_entries' => $can('blocklists') ? $client->blocklistEntries()->count() : null,
                'calendar_connections' => $can('calendars') ? $client->calendarConnections()->where('status', 'connected')->count() : null,
                'files' => $can('files') ? $client->files()->count() : null,
            ],
            'blocklist_by_category' => $can('blocklists') ? $client->blocklistEntries()->selectRaw('category, count(*) as total')->groupBy('category')->pluck('total', 'category') : null,
            'recent_activity' => $user->hasPermission('audit.view') || $user->canAccessClient($client)
                ? AuditLog::where('client_id', $client->id)->latest('id')->limit(15)->get(['id', 'actor_type', 'actor_label', 'action', 'resource_type', 'created_at'])
                : [],
        ]]);
    }

    public function statusHistory(Client $client): JsonResponse
    {
        Gate::authorize('view-client', $client);

        return response()->json(['data' => $client->statusHistory()->latest('id')->limit(100)->get()]);
    }
}
