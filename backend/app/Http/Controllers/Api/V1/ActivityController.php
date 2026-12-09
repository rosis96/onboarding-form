<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Client;
use App\Support\CsvSafety;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ActivityController extends Controller
{
    private function filtered(Request $request): Builder
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date'], 'per_page' => ['nullable', 'integer', 'max:200']]);
        $query = AuditLog::query();
        foreach (['actor_type', 'client_id', 'resource_type', 'actor_id'] as $filter) {
            if ($request->filled($filter)) {
                $query->where($filter, $request->string($filter));
            }
        }
        if ($request->filled('action')) {
            $query->where('action', 'like', str_replace(['%', '_'], ['\%', '\_'], (string) $request->string('action')).'%');
        }
        if ($request->filled('from')) {
            $query->where('created_at', '>=', $request->date('from'));
        }
        if ($request->filled('to')) {
            $query->where('created_at', '<=', $request->date('to')->endOfDay());
        }
        if ($search = $request->string('search')->trim()->value()) {
            $query->where(fn ($q) => $q->where('actor_label', 'like', "%{$search}%")->orWhere('action', 'like', "%{$search}%"));
        }

        return $query->latest('created_at')->latest('id');
    }

    public function index(Request $request): JsonResponse
    {
        $page = $this->filtered($request)->paginate($request->integer('per_page', 50));
        $clients = Client::withTrashed()->whereIn('id', collect($page->items())->pluck('client_id')->filter()->unique())->pluck('company_name', 'id');

        return response()->json([
            'data' => collect($page->items())->map(fn (AuditLog $log) => $log->toArray() + ['client_name' => $clients[$log->client_id] ?? null]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /**
     * Activity for one client (visible to anyone who can view the client).
     */
    public function client(Request $request, Client $client): JsonResponse
    {
        Gate::authorize('view-client', $client);
        $page = AuditLog::where('client_id', $client->id)
            ->when(! $request->user()->hasPermission('audit.view'), fn ($q) => $q->where('action', 'not like', 'access_link.%'))
            ->when($request->filled('action'), fn ($q) => $q->where('action', 'like', str_replace(['%', '_'], ['\%', '\_'], (string) $request->string('action')).'%'))
            ->latest('created_at')->latest('id')
            ->paginate(min(100, $request->integer('per_page', 30)), ['id', 'actor_type', 'actor_label', 'action', 'resource_type', 'resource_id', 'metadata', 'created_at']);

        return response()->json(['data' => $page->items(), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]]);
    }

    public function export(Request $request): StreamedResponse
    {
        $query = $this->filtered($request);

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'wb');
            fputcsv($out, ['time', 'actor_type', 'actor', 'action', 'resource_type', 'resource_id', 'client_id', 'ip_address', 'metadata'], ',', '"', '');
            $query->limit(100000)->chunk(2000, function ($logs) use ($out) {
                foreach ($logs as $log) {
                    fputcsv($out, CsvSafety::row([$log->created_at, $log->actor_type, $log->actor_label, $log->action, $log->resource_type, $log->resource_id, $log->client_id, $log->ip_address, json_encode($log->metadata)]), ',', '"', '');
                }
            });
            fclose($out);
        }, 'activity-log-'.now()->format('Ymd-His').'.csv', ['Content-Type' => 'text/csv']);
    }
}
