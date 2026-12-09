<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\RunBlocklistCheck;
use App\Models\BlocklistCheckJob;
use App\Models\BlocklistEntry;
use App\Models\BlocklistImport;
use App\Models\Client;
use App\Models\GlobalSuppressionEntry;
use App\Services\AuditLogger;
use App\Services\Blocklists\BlocklistNormalizer;
use App\Services\Blocklists\BlocklistService;
use App\Services\Files\FileService;
use App\Services\ReadinessService;
use App\Support\CsvSafety;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class BlocklistController extends Controller
{
    public function __construct(
        private readonly BlocklistService $blocklists,
        private readonly FileService $files,
        private readonly AuditLogger $audit,
    ) {}

    /**
     * @return array{type: string, id: string|null, label: string|null}
     */
    private function actor(Request $request): array
    {
        return ['type' => 'user', 'id' => $request->user()->id, 'label' => $request->user()->name];
    }

    private function authorizeArea(Client $client, string $action): void
    {
        Gate::authorize('client-area', [$client, 'blocklists', $action]);
    }

    public function index(Request $request, Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'view');
        $request->validate(['per_page' => ['nullable', 'integer', 'max:200']]);

        $query = BlocklistEntry::where('client_id', $client->id);
        if ($search = $request->string('search')->trim()->value()) {
            $query->where(fn ($q) => $q->where('normalized_value', 'like', '%'.mb_strtolower($search).'%')->orWhere('original_value', 'like', "%{$search}%"));
        }
        foreach (['category', 'entry_type', 'source'] as $filter) {
            if ($request->filled($filter)) {
                $query->whereIn($filter, (array) $request->input($filter));
            }
        }
        if ($request->filled('import_id')) {
            $query->where('blocklist_import_id', $request->string('import_id'));
        }
        $sort = in_array($request->input('sort'), ['normalized_value', 'entry_type', 'category', 'created_at'], true) ? $request->input('sort') : 'created_at';
        $page = $query->orderBy($sort, $request->input('direction') === 'asc' ? 'asc' : 'desc')->paginate($request->integer('per_page', 50));

        return response()->json([
            'data' => $page->items(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function stats(Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'view');
        $base = BlocklistEntry::where('client_id', $client->id);

        return response()->json(['data' => [
            'total' => (clone $base)->count(),
            'by_category' => (clone $base)->selectRaw('category, count(*) as total')->groupBy('category')->pluck('total', 'category'),
            'by_type' => (clone $base)->selectRaw('entry_type, count(*) as total')->groupBy('entry_type')->pluck('total', 'entry_type'),
            'protected' => (clone $base)->where('is_protected', true)->count(),
            'categories' => BlocklistNormalizer::CATEGORIES,
            'types' => BlocklistNormalizer::TYPES,
            'confirmed_by_client' => $client->setting('blocklist_confirmed_at'),
        ]]);
    }

    public function store(Request $request, Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'manage');
        $data = $request->validate([
            'value' => ['required', 'string', 'max:1000'],
            'entry_type' => ['nullable', Rule::in(['auto', ...BlocklistNormalizer::TYPES])],
            'category' => ['required', Rule::in(array_keys(BlocklistNormalizer::CATEGORIES))],
            'notes' => ['nullable', 'string', 'max:2000'],
            'preserve_subdomain' => ['sometimes', 'boolean'],
        ]);
        $entry = $this->blocklists->addManual($client, $data['value'], $data['entry_type'] ?? null, $data['category'], $data['notes'] ?? null, $this->actor($request), (bool) ($data['preserve_subdomain'] ?? false));
        app(ReadinessService::class)->recalculate($client);

        return response()->json(['data' => $entry], 201);
    }

    public function update(Request $request, Client $client, BlocklistEntry $entry): JsonResponse
    {
        $this->authorizeArea($client, 'manage');
        abort_unless($entry->client_id === $client->id, 404);
        $data = $request->validate([
            'value' => ['sometimes', 'string', 'max:1000'],
            'category' => ['sometimes', Rule::in(array_keys(BlocklistNormalizer::CATEGORIES))],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ]);
        if ($entry->is_protected && ! $request->user()->hasPermission('suppression.manage')) {
            abort(403, 'Opt-out suppression records can only be changed by users who manage suppression rules.');
        }

        if (isset($data['value'])) {
            $result = app(BlocklistNormalizer::class)->normalize($data['value'], $entry->entry_type);
            abort_if($result['error'] !== null, 422, $result['error'] ?? 'Invalid value');
            $entry->original_value = $data['value'];
            $entry->normalized_value = $result['normalized'];
        }
        $entry->fill(array_intersect_key($data, array_flip(['category', 'notes'])))->save();
        $this->audit->user($request->user(), 'blocklist.entry_updated', $entry, array_keys($data));

        return response()->json(['data' => $entry]);
    }

    public function bulkDelete(Request $request, Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'manage');
        $data = $request->validate(['ids' => ['required', 'array', 'max:5000'], 'ids.*' => ['string'], 'confirm' => ['accepted']]);

        return response()->json(['data' => $this->blocklists->delete($client, $data['ids'], $this->actor($request), $request->user()->hasPermission('suppression.manage'))]);
    }

    public function importUpload(Request $request, Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'manage');
        $request->validate(['file' => ['required', 'file']]);
        $file = $this->files->store($request->file('file'), $client, 'blocklist', 'user', $request->user()->id, null, null, ['csv', 'xlsx', 'txt']);

        return response()->json(['data' => $this->blocklists->startFileImport($client, $file, $this->actor($request))], 201);
    }

    public function importPreview(Request $request, Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'manage');
        $data = $request->validate([
            'import_id' => ['nullable', 'string'],
            'text' => ['nullable', 'string', 'max:2000000'],
            'mapping' => ['nullable', 'array'],
            'default_category' => ['nullable', Rule::in(array_keys(BlocklistNormalizer::CATEGORIES))],
            'preserve_subdomains' => ['sometimes', 'boolean'],
        ]);

        $import = ! empty($data['import_id'])
            ? BlocklistImport::where('client_id', $client->id)->findOrFail($data['import_id'])
            : $this->blocklists->startPasteImport($client, (string) ($data['text'] ?? ''), $this->actor($request));

        return response()->json(['data' => $this->blocklists->preview($import, $data['mapping'] ?? ['columns' => [['column' => 0, 'type' => 'auto']]], $data['default_category'] ?? 'other', (bool) ($data['preserve_subdomains'] ?? false))]);
    }

    public function importRows(Request $request, Client $client, BlocklistImport $import): JsonResponse
    {
        $this->authorizeArea($client, 'view');
        abort_unless($import->client_id === $client->id, 404);
        $query = $import->rows()->orderBy('row_number');
        if ($request->filled('status')) {
            $query->whereIn('status', (array) $request->input('status'));
        }
        $page = $query->paginate(min(200, $request->integer('per_page', 50)));

        return response()->json(['data' => $page->items(), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]]);
    }

    public function importConfirm(Request $request, Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'manage');
        $request->validate(['import_id' => ['required', 'string']]);
        $import = BlocklistImport::where('client_id', $client->id)->findOrFail($request->string('import_id'));
        $import = $this->blocklists->confirm($import, $this->actor($request));
        app(ReadinessService::class)->recalculate($client);

        return response()->json(['data' => ['import' => $this->blocklists->presentImport($import), 'summary' => $this->blocklists->summary($import)]]);
    }

    public function imports(Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'view');

        return response()->json(['data' => BlocklistImport::where('client_id', $client->id)->latest()->limit(100)->get()->map(fn ($i) => $this->blocklists->presentImport($i))]);
    }

    public function exportInvalid(Request $request, Client $client, BlocklistImport $import): StreamedResponse
    {
        $this->authorizeArea($client, 'view');
        abort_unless($import->client_id === $client->id, 404);
        $this->audit->user($request->user(), 'blocklist.invalid_exported', $import);

        return response()->streamDownload(function () use ($import) {
            $out = fopen('php://output', 'wb');
            fputcsv($out, ['row', 'value', 'status', 'error'], ',', '"', '');
            $import->rows()->whereIn('status', ['invalid', 'duplicate_in_file', 'duplicate_existing'])->orderBy('row_number')
                ->chunk(2000, function ($rows) use ($out) {
                    foreach ($rows as $row) {
                        fputcsv($out, CsvSafety::row([$row->row_number, $row->original_value, $row->status, $row->error]), ',', '"', '');
                    }
                });
            fclose($out);
        }, 'invalid-blocklist-rows.csv', ['Content-Type' => 'text/csv']);
    }

    public function export(Request $request, Client $client): StreamedResponse
    {
        $this->authorizeArea($client, 'view');
        $this->audit->user($request->user(), 'blocklist.exported', $client);
        $categories = (array) $request->input('category', []);

        return response()->streamDownload(function () use ($client, $categories) {
            $out = fopen('php://output', 'wb');
            fputcsv($out, ['type', 'normalized_value', 'original_value', 'category', 'source', 'protected', 'added_at'], ',', '"', '');
            BlocklistEntry::where('client_id', $client->id)
                ->when($categories !== [], fn ($q) => $q->whereIn('category', $categories))
                ->orderBy('entry_type')->chunkById(5000, function ($entries) use ($out) {
                    foreach ($entries as $e) {
                        fputcsv($out, CsvSafety::row([$e->entry_type, $e->normalized_value, $e->original_value, $e->category, $e->source, $e->is_protected, $e->created_at?->toDateTimeString()]), ',', '"', '');
                    }
                });
            fclose($out);
        }, str($client->company_name)->slug().'-blocklist.csv', ['Content-Type' => 'text/csv']);
    }

    public function check(Request $request, Client $client): JsonResponse
    {
        $this->authorizeArea($client, 'view');
        $data = $request->validate([
            'file' => ['required', 'file'],
            'mapping' => ['nullable', 'array'],
            'mapping.email' => ['nullable', 'integer', 'min:0'],
            'mapping.domain' => ['nullable', 'integer', 'min:0'],
            'mapping.company' => ['nullable', 'integer', 'min:0'],
            'mapping.linkedin' => ['nullable', 'integer', 'min:0'],
        ]);
        $file = $this->files->store($request->file('file'), $client, 'lead_list', 'user', $request->user()->id, null, null, ['csv', 'xlsx']);

        $mapping = array_filter($data['mapping'] ?? [], fn ($v) => $v !== null);
        if ($mapping === []) {
            $inspection = $this->blocklists->startFileImport($client, $file, ['type' => 'system', 'id' => null]);
            BlocklistImport::whereKey($inspection['import']['id'])->update(['status' => 'cancelled']);
            foreach ($inspection['suggested_mapping']['columns'] as $col) {
                $key = match ($col['type']) {
                    'email' => 'email',
                    'domain' => 'domain',
                    'company_name' => 'company',
                    'linkedin_company', 'linkedin_profile' => 'linkedin',
                    default => null,
                };
                if ($key && ! isset($mapping[$key])) {
                    $mapping[$key] = $col['column'];
                }
            }
        }
        abort_if($mapping === [], 422, 'Could not detect an email, website, company or LinkedIn column. Provide a column mapping.');

        $job = new BlocklistCheckJob(['uploaded_file_id' => $file->id, 'status' => 'queued', 'column_mapping' => $mapping, 'created_by' => $request->user()->id]);
        $job->client_id = $client->id;
        $job->save();
        $this->audit->user($request->user(), 'blocklist.check_requested', $job);

        // Small files are checked immediately; larger ones run on the queue.
        if ($file->size < 2 * 1024 * 1024) {
            RunBlocklistCheck::dispatchSync($job->id);
        } else {
            RunBlocklistCheck::dispatch($job->id);
        }

        return response()->json(['data' => $this->presentCheck($job->refresh())], 201);
    }

    public function checkStatus(Client $client, BlocklistCheckJob $job): JsonResponse
    {
        $this->authorizeArea($client, 'view');
        abort_unless($job->client_id === $client->id, 404);

        return response()->json(['data' => $this->presentCheck($job)]);
    }

    /**
     * @return array<string, mixed>
     */
    private function presentCheck(BlocklistCheckJob $job): array
    {
        return [
            'id' => $job->id,
            'status' => $job->status,
            'total_rows' => $job->total_rows,
            'matched_rows' => $job->matched_rows,
            'unmatched_rows' => $job->unmatched_rows,
            'summary' => $job->summary,
            'error' => $job->status === 'failed' ? 'The check failed. Verify the file format and try again.' : null,
            'result_file_id' => $job->result_file_id,
            'result_url' => $job->result_file_id && $job->resultFile ? $this->files->temporaryUrl($job->resultFile) : null,
            'completed_at' => $job->completed_at?->toIso8601String(),
        ];
    }

    // ----- Global suppression (opt-outs that apply to every client) -----

    public function globalIndex(Request $request): JsonResponse
    {
        $query = GlobalSuppressionEntry::query()->latest();
        if ($search = $request->string('search')->trim()->value()) {
            $query->where('normalized_value', 'like', '%'.mb_strtolower($search).'%');
        }
        $page = $query->paginate(min(200, $request->integer('per_page', 50)));

        return response()->json(['data' => $page->items(), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]]);
    }

    public function globalStore(Request $request): JsonResponse
    {
        $data = $request->validate([
            'value' => ['required', 'string', 'max:1000'],
            'entry_type' => ['nullable', Rule::in(['auto', ...BlocklistNormalizer::TYPES])],
            'reason' => ['required', Rule::in(['opt_out', 'legal', 'complaint', 'manual'])],
            'notes' => ['nullable', 'string', 'max:2000'],
            'client_id' => ['nullable', 'exists:clients,id'],
        ]);
        $entry = $this->blocklists->addGlobal($data['value'], $data['entry_type'] ?? null, $data['reason'], $data['notes'] ?? null, $data['client_id'] ?? null, $request->user()->id);
        $this->audit->user($request->user(), 'suppression.global_added', $entry, ['type' => $entry->entry_type, 'reason' => $entry->reason]);

        return response()->json(['data' => $entry], 201);
    }

    public function globalDestroy(Request $request, GlobalSuppressionEntry $entry): JsonResponse
    {
        $request->validate(['confirm' => ['accepted']]);
        $entry->delete();
        $this->audit->user($request->user(), 'suppression.global_removed', $entry, ['type' => $entry->entry_type]);

        return response()->json(['data' => ['ok' => true]]);
    }
}
