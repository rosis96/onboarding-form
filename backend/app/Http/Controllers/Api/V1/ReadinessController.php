<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientReadinessItem;
use App\Models\ReadinessChecklistTemplate;
use App\Services\AuditLogger;
use App\Services\ReadinessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ReadinessController extends Controller
{
    public function __construct(private readonly ReadinessService $readiness, private readonly AuditLogger $audit) {}

    public function show(Client $client): JsonResponse
    {
        Gate::authorize('view-client', $client);
        $this->readiness->recalculate($client);
        $items = $client->readinessItems()->with('updater:id,name')->orderBy('position')->get();

        return response()->json(['data' => [
            'items' => $items,
            'summary' => $this->readiness->summarize($items),
        ]]);
    }

    public function update(Request $request, Client $client, ClientReadinessItem $item): JsonResponse
    {
        Gate::authorize('client-permission', [$client, 'readiness.manage']);
        abort_unless($item->client_id === $client->id, 404);
        $data = $request->validate([
            'status' => ['nullable', Rule::in(['complete', 'incomplete', 'not_applicable', 'blocked'])],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $item = $this->readiness->setManualStatus($item, $data['status'] ?? null, $request->user(), $data['notes'] ?? null);
        $this->audit->user($request->user(), 'readiness.updated', $item, ['key' => $item->key, 'status' => $data['status'] ?? null], $client->id);

        return response()->json(['data' => $item]);
    }

    public function templates(): JsonResponse
    {
        return response()->json(['data' => ReadinessChecklistTemplate::with(['items' => fn ($q) => $q->orderBy('position')])->get()]);
    }

    public function updateTemplateItem(Request $request, ReadinessChecklistTemplate $template, string $item): JsonResponse
    {
        $model = $template->items()->findOrFail($item);
        $data = $request->validate([
            'label' => ['sometimes', 'string', 'max:255'],
            'department' => ['sometimes', 'nullable', 'string', 'max:50'],
            'is_blocking' => ['sometimes', 'boolean'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'position' => ['sometimes', 'integer', 'min:0'],
        ]);
        $model->fill($data)->save();
        $this->audit->user($request->user(), 'readiness.template_updated', $template, ['item' => $model->key ?? $item, 'fields' => array_keys($data)]);

        return response()->json(['data' => $model]);
    }
}
