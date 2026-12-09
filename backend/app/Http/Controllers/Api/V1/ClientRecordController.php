<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\ConflictException;
use App\Http\Controllers\Controller;
use App\Models\CaseStudy;
use App\Models\Client;
use App\Models\IcpProfile;
use App\Models\SenderProfile;
use App\Models\Service;
use App\Services\AuditLogger;
use App\Services\Forms\EntitySyncService;
use App\Services\ReadinessService;
use App\Support\ClientEntities;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * Consistent CRUD for every client-owned record type registered in ClientEntities.
 * Authorization is enforced per client (assignment/visibility) and per data area.
 */
class ClientRecordController extends Controller
{
    /** Attributes handled by child-record sync rather than direct assignment. */
    private const CHILD_KEYS = [
        'outcomes', 'offers', 'icp_profile_ids', 'service_ids', 'industries', 'locations', 'job_titles',
        'buying_signals', 'exclusions', 'results', 'permissions', 'completed',
    ];

    public function __construct(private readonly AuditLogger $audit, private readonly ReadinessService $readiness) {}

    /**
     * @return array<string, mixed>
     */
    private function definition(string $entity): array
    {
        $definition = ClientEntities::get($entity);
        abort_if($definition === null, 404);

        return $definition;
    }

    /**
     * @param  array<string, mixed>  $definition
     */
    private function authorizeArea(Client $client, array $definition, string $action): void
    {
        $user = request()->user();
        abort_unless($user->canAccessClient($client), 403, 'You do not have access to this client.');

        $permission = $action === 'view'
            ? ($definition['permission_view'] ?? null)
            : ($definition['permission_manage'] ?? null);

        $allowed = $permission
            ? $user->hasPermission($permission)
            : Gate::allows('client-area', [$client, $definition['area'], $action]);

        abort_unless($allowed, 403, 'You do not have permission to '.($action === 'view' ? 'view' : 'change').' this information.');
    }

    /**
     * @param  array<string, mixed>  $definition
     */
    private function query(Client $client, array $definition): Builder
    {
        /** @var class-string<Model> $class */
        $class = $definition['model'];

        return $class::query()->where('client_id', $client->id)->with($definition['with'] ?? []);
    }

    public function index(Request $request, Client $client, string $entity): JsonResponse
    {
        $definition = $this->definition($entity);
        $this->authorizeArea($client, $definition, 'view');

        if (! empty($definition['singleton'])) {
            return response()->json(['data' => $this->query($client, $definition)->first()]);
        }

        $query = $this->query($client, $definition);
        if (($search = $request->string('search')->trim()->value()) && ! empty($definition['search'])) {
            $query->where(function (Builder $q) use ($definition, $search) {
                foreach ($definition['search'] as $column) {
                    $q->orWhere($column, 'like', "%{$search}%");
                }
            });
        }
        foreach ($definition['filters'] ?? [] as $filter) {
            if ($request->filled($filter)) {
                $query->whereIn($filter, (array) $request->input($filter));
            }
        }
        if ($request->boolean('trashed') && method_exists($definition['model'], 'bootSoftDeletes')) {
            $query->onlyTrashed();
        }

        $sort = in_array($request->input('sort'), $definition['sort'] ?? [], true) ? $request->input('sort') : ($definition['sort'][0] ?? 'created_at');
        $direction = $request->input('direction') === 'desc' ? 'desc' : 'asc';
        if ($sort === 'created_at' && ! $request->filled('direction')) {
            $direction = 'desc';
        }
        $query->orderBy($sort, $direction);

        $page = $query->paginate(min(100, max(1, $request->integer('per_page', 50))));

        return response()->json([
            'data' => $page->items(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    /**
     * Cross-client listing for global module pages (e.g. all sender profiles). Scoped to visible clients
     * and to the data area the user may view.
     */
    public function global(Request $request, string $entity): JsonResponse
    {
        $definition = $this->definition($entity);
        $user = $request->user();
        $permission = $definition['permission_view'] ?? "{$definition['area']}.view";
        abort_unless($user->hasPermission($permission), 403, 'You do not have permission to view this information.');

        /** @var class-string<Model> $class */
        $class = $definition['model'];
        $query = $class::query()
            ->whereIn('client_id', Client::visibleTo($user)->select('id'))
            ->with(array_merge($definition['with'] ?? [], ['client:id,company_name,reference,status']));

        if (($search = $request->string('search')->trim()->value()) && ! empty($definition['search'])) {
            $query->where(function (Builder $q) use ($definition, $search) {
                foreach ($definition['search'] as $column) {
                    $q->orWhere($column, 'like', "%{$search}%");
                }
            });
        }
        foreach ($definition['filters'] ?? [] as $filter) {
            if ($request->filled($filter)) {
                $query->whereIn($filter, (array) $request->input($filter));
            }
        }
        if ($request->filled('client_id')) {
            $query->where('client_id', $request->string('client_id'));
        }
        $sort = in_array($request->input('sort'), $definition['sort'] ?? [], true) ? $request->input('sort') : null;
        $sort ? $query->orderBy($sort, $request->input('direction') === 'desc' ? 'desc' : 'asc') : $query->latest();
        $page = $query->paginate(min(100, max(1, $request->integer('per_page', 25))));

        return response()->json([
            'data' => $page->items(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    /**
     * Compares a model timestamp with a client-supplied ISO-8601 string at second precision.
     */
    public static function sameMoment(\DateTimeInterface $actual, string $expected): bool
    {
        try {
            return $actual->getTimestamp() === CarbonImmutable::parse($expected)->getTimestamp();
        } catch (\Throwable) {
            return false;
        }
    }

    public function show(Client $client, string $entity, string $record): JsonResponse
    {
        $definition = $this->definition($entity);
        $this->authorizeArea($client, $definition, 'view');

        return response()->json(['data' => $this->query($client, $definition)->findOrFail($record)]);
    }

    public function store(Request $request, Client $client, string $entity): JsonResponse
    {
        $definition = $this->definition($entity);
        $this->authorizeArea($client, $definition, 'manage');
        $data = $this->validated($request, $definition, true);

        $model = DB::transaction(function () use ($definition, $client, $data, $request, $entity) {
            /** @var Model $model */
            $model = ! empty($definition['singleton'])
                ? ($definition['model']::where('client_id', $client->id)->first() ?? new $definition['model'])
                : new $definition['model'];
            $model->client_id = $client->id;
            $this->fill($model, $definition, $data, $request, $entity, true);
            $model->save();
            $this->syncChildren($model, $client, $data);

            return $model;
        });

        $this->audit->user($request->user(), "record.{$entity}.created", $model, ['fields' => array_keys($data)], $client->id);
        $this->afterChange($client);

        return response()->json(['data' => $this->query($client, $definition)->find($model->getKey())], 201);
    }

    public function update(Request $request, Client $client, string $entity, ?string $record = null): JsonResponse
    {
        $definition = $this->definition($entity);
        $this->authorizeArea($client, $definition, 'manage');
        $data = $this->validated($request, $definition, false);

        /** @var Model $model */
        $model = ! empty($definition['singleton'])
            ? ($definition['model']::where('client_id', $client->id)->first() ?? tap(new $definition['model'], fn ($m) => $m->client_id = $client->id))
            : $definition['model']::where('client_id', $client->id)->findOrFail($record);

        $expected = $request->input('updated_at');
        if ($model->exists && $expected && $model->updated_at && ! self::sameMoment($model->updated_at, (string) $expected)) {
            throw new ConflictException('This record was changed by someone else. Reload to see the latest version.');
        }

        DB::transaction(function () use ($model, $definition, $data, $request, $entity, $client) {
            $this->fill($model, $definition, $data, $request, $entity, false);
            if (method_exists($model, 'markOverridden')) {
                $model->markOverridden(array_keys(array_intersect_key($model->getDirty(), $data)));
            }
            $model->save();
            $this->syncChildren($model, $client, $data);
        });

        $this->audit->user($request->user(), "record.{$entity}.updated", $model, ['fields' => array_keys($data)], $client->id);
        $this->afterChange($client);

        return response()->json(['data' => $this->query($client, $definition)->find($model->getKey())]);
    }

    public function destroy(Request $request, Client $client, string $entity, string $record): JsonResponse
    {
        $definition = $this->definition($entity);
        $this->authorizeArea($client, $definition, 'manage');
        $model = $definition['model']::where('client_id', $client->id)->findOrFail($record);
        $model->delete();
        $this->audit->user($request->user(), "record.{$entity}.deleted", $model, [], $client->id);
        $this->afterChange($client);

        return response()->json(['data' => ['ok' => true]]);
    }

    public function restore(Request $request, Client $client, string $entity, string $record): JsonResponse
    {
        $definition = $this->definition($entity);
        $this->authorizeArea($client, $definition, 'manage');
        $model = $definition['model']::onlyTrashed()->where('client_id', $client->id)->findOrFail($record);
        $model->restore();
        $this->audit->user($request->user(), "record.{$entity}.restored", $model, [], $client->id);
        $this->afterChange($client);

        return response()->json(['data' => $this->query($client, $definition)->find($model->getKey())]);
    }

    public function reorder(Request $request, Client $client, string $entity): JsonResponse
    {
        $definition = $this->definition($entity);
        $this->authorizeArea($client, $definition, 'manage');
        $data = $request->validate(['ids' => ['required', 'array', 'max:500'], 'ids.*' => ['string']]);

        DB::transaction(function () use ($definition, $client, $data) {
            foreach ($data['ids'] as $position => $id) {
                $definition['model']::where('client_id', $client->id)->whereKey($id)->update(['position' => $position]);
            }
        });

        return response()->json(['data' => ['ok' => true]]);
    }

    /**
     * Record a sender authorization (e.g. written confirmation received outside the form).
     */
    public function authorizeSender(Request $request, Client $client, SenderProfile $sender): JsonResponse
    {
        abort_unless($sender->client_id === $client->id, 404);
        $this->authorizeArea($client, $this->definition('senders'), 'manage');
        $data = $request->validate([
            'authorized_by_name' => ['required', 'string', 'max:255'],
            'authorized_by_email' => ['nullable', 'email', 'max:254'],
            'statement' => ['required', 'string', 'max:2000'],
        ]);

        $authorization = $sender->authorizations()->create($data + ['client_id' => $client->id, 'source' => 'admin', 'ip_address' => $request->ip(), 'confirmed_at' => now()]);
        $this->audit->user($request->user(), 'sender.authorization_recorded', $sender, ['by' => $data['authorized_by_name']], $client->id);

        return response()->json(['data' => $authorization], 201);
    }

    /**
     * @param  array<string, mixed>  $definition
     * @return array<string, mixed>
     */
    private function validated(Request $request, array $definition, bool $creating): array
    {
        $rules = $definition['rules'];
        if (! $creating) {
            foreach ($rules as $key => $rule) {
                if (! str_contains($key, '.') && is_array($rule) && in_array('required', $rule, true)) {
                    $rules[$key] = ['sometimes', ...$rule];
                }
            }
        }

        $validator = Validator::make($request->all(), $rules);
        $data = $validator->validate();

        // Only top-level declared keys are kept (prevents mass assignment of other columns).
        return array_intersect_key($data, array_flip(array_filter(array_keys($definition['rules']), fn ($k) => ! str_contains($k, '.'))));
    }

    /**
     * @param  array<string, mixed>  $definition
     * @param  array<string, mixed>  $data
     */
    private function fill(Model $model, array $definition, array $data, Request $request, string $entity, bool $creating): void
    {
        // Child keys are synced to related tables, unless the model stores them as its own JSON column.
        $childKeys = array_filter(self::CHILD_KEYS, fn (string $key) => ! $model->hasCast($key, ['array', 'json', 'collection', 'object']));
        $attributes = array_diff_key($data, array_flip($childKeys));

        if (! empty($definition['approval']) && array_key_exists('approval_status', $attributes)) {
            $status = $attributes['approval_status'];
            if ($status === 'approved') {
                Gate::authorize('client-area', [$model->client ?? Client::find($model->client_id), $definition['area'], 'manage']);
                if ($model instanceof SenderProfile && ! ($model->exists && $model->hasActiveAuthorization())) {
                    throw ValidationException::withMessages(['approval_status' => 'Record the sender\'s authorization before approving this identity for outreach.']);
                }
                if ($model->approval_status !== 'approved') {
                    $model->approved_by = $request->user()->id;
                    $model->approved_at = now();
                }
            } else {
                $model->approved_by = null;
                $model->approved_at = null;
            }
        }

        if ($entity === 'notes') {
            if ($creating) {
                $model->author_id = $request->user()->id;
            }
            if (array_key_exists('completed', $data)) {
                $model->completed_at = $data['completed'] ? now() : null;
                $model->completed_by = $data['completed'] ? $request->user()->id : null;
            }
        }
        if ($entity === 'domains' && isset($attributes['domain'])) {
            $attributes['domain'] = app(EntitySyncService::class)->normalizeDomain($attributes['domain']);
        }
        if ($entity === 'case-studies' && isset($attributes['visibility']) && in_array($attributes['visibility'], CaseStudy::EXTERNAL_VISIBILITIES, true)
            && ($attributes['approval_status'] ?? $model->approval_status) !== 'approved') {
            throw ValidationException::withMessages(['visibility' => 'Approve the case study before making it available for external use.']);
        }

        if ($creating && Schema::hasColumn($model->getTable(), 'source')) {
            $model->source = 'admin';
        }
        $model->fill($attributes);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function syncChildren(Model $model, Client $client, array $data): void
    {
        $base = ['client_id' => $client->id];
        $ownedIds = fn (string $class, array $ids) => $class::where('client_id', $client->id)->whereIn('id', $ids)->pluck('id')->all();

        if ($model instanceof Service) {
            if (array_key_exists('outcomes', $data)) {
                $model->outcomes()->delete();
                foreach ($data['outcomes'] as $outcome) {
                    $model->outcomes()->create($base + $outcome);
                }
            }
            if (array_key_exists('offers', $data)) {
                $model->offers()->delete();
                foreach ($data['offers'] as $offer) {
                    $model->offers()->create($base + $offer);
                }
            }
            if (array_key_exists('icp_profile_ids', $data)) {
                $model->icpProfiles()->sync($ownedIds(IcpProfile::class, $data['icp_profile_ids']));
            }
        }

        if ($model instanceof IcpProfile) {
            foreach (['industries' => 'industries', 'locations' => 'locations', 'job_titles' => 'jobTitles', 'buying_signals' => 'buyingSignals', 'exclusions' => 'exclusions'] as $key => $relation) {
                if (array_key_exists($key, $data)) {
                    $model->{$relation}()->delete();
                    foreach ($data[$key] as $row) {
                        $model->{$relation}()->create($base + $row);
                    }
                }
            }
            if (array_key_exists('service_ids', $data)) {
                $model->services()->sync($ownedIds(Service::class, $data['service_ids']));
            }
        }

        if ($model instanceof CaseStudy) {
            if (array_key_exists('results', $data)) {
                $model->results()->delete();
                foreach ($data['results'] as $result) {
                    $model->results()->create($base + $result);
                }
            }
            if (array_key_exists('permissions', $data)) {
                $allowed = ['use_customer_name', 'use_customer_logo', 'mention_results', 'share_documents', 'share_testimonial', 'share_with_prospects', 'use_anonymized'];
                $model->permissions()->updateOrCreate(['case_study_id' => $model->id], $base + array_intersect_key($data['permissions'], array_flip($allowed)));
            }
            if (array_key_exists('service_ids', $data)) {
                $model->services()->sync($ownedIds(Service::class, $data['service_ids']));
            }
            if (array_key_exists('icp_profile_ids', $data)) {
                $model->icpProfiles()->sync($ownedIds(IcpProfile::class, $data['icp_profile_ids']));
            }
        }
    }

    private function afterChange(Client $client): void
    {
        $client->touchActivity();
        $this->readiness->recalculate($client);
    }
}
