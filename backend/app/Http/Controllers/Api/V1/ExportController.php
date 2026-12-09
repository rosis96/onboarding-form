<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\RunExport;
use App\Models\Client;
use App\Models\ExportFile;
use App\Models\ExportJob;
use App\Services\AuditLogger;
use App\Services\Exports\ExportDataBuilder;
use App\Services\Exports\ExportRenderer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExportController extends Controller
{
    public function __construct(private readonly ExportDataBuilder $builder, private readonly AuditLogger $audit) {}

    public function options(Request $request): JsonResponse
    {
        return response()->json(['data' => [
            'formats' => ExportRenderer::FORMATS,
            'categories' => collect(ExportDataBuilder::CATEGORIES)->map(fn ($c, $key) => ['key' => $key, 'label' => $c[0], 'allowed' => $request->user()->hasPermission("{$c[1]}.view")])->values(),
            'departments' => collect(ExportDataBuilder::DEPARTMENTS)->map(fn ($cats, $key) => ['key' => $key, 'categories' => $cats])->values(),
            'can_include_notes' => $request->user()->hasPermission('notes.view'),
        ]]);
    }

    public function index(Request $request): JsonResponse
    {
        $query = ExportJob::query()->with('client:id,company_name', 'requester:id,name', 'files:id,export_job_id,filename,size,mime_type,download_count');
        if (! $request->user()->hasPermission('exports.manage')) {
            $query->where('requested_by', $request->user()->id);
        }
        if ($request->filled('client_id')) {
            $query->where('client_id', $request->string('client_id'));
        }
        $page = $query->latest()->paginate(min(100, $request->integer('per_page', 25)));

        return response()->json([
            'data' => collect($page->items())->map(fn (ExportJob $j) => $this->present($j)),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function store(Request $request, Client $client): JsonResponse
    {
        Gate::authorize('view-client', $client);
        abort_unless($request->user()->hasPermission('exports.create'), 403, 'You do not have permission to export client data.');
        $data = $request->validate([
            'format' => ['required', Rule::in(ExportRenderer::FORMATS)],
            'department' => ['nullable', Rule::in(array_keys(ExportDataBuilder::DEPARTMENTS))],
            'categories' => ['required_without:department', 'array'],
            'categories.*' => [Rule::in(array_keys(ExportDataBuilder::CATEGORIES))],
            'include_internal_notes' => ['sometimes', 'boolean'],
            'include_attachments' => ['sometimes', 'boolean'],
            'external_case_studies_only' => ['sometimes', 'boolean'],
            'idempotency_key' => ['nullable', 'string', 'max:64'],
        ]);

        if (! empty($data['idempotency_key'])) {
            $existing = ExportJob::where('idempotency_key', hash('sha256', $request->user()->id.$data['idempotency_key']))->first();
            if ($existing) {
                return response()->json(['data' => $this->present($existing->load('files'))]);
            }
        }

        $requested = $data['categories'] ?? ExportDataBuilder::DEPARTMENTS[$data['department']];
        $categories = $this->builder->allowedCategories($request->user(), $client, $requested);
        abort_if($categories === [], 403, 'You do not have permission to export any of the selected information.');
        if (($data['include_internal_notes'] ?? false) && ! $request->user()->hasPermission('notes.view')) {
            abort(403, 'You do not have permission to export internal notes.');
        }

        $job = ExportJob::create([
            'client_id' => $client->id,
            'requested_by' => $request->user()->id,
            'scope' => 'client',
            'department' => $data['department'] ?? null,
            'categories' => $categories,
            'format' => $data['format'],
            'filters' => ['external_case_studies_only' => (bool) ($data['external_case_studies_only'] ?? ($data['department'] ?? null) === 'copywriting')],
            'include_internal_notes' => (bool) ($data['include_internal_notes'] ?? false),
            'include_attachments' => (bool) ($data['include_attachments'] ?? false),
            'status' => 'queued',
            'idempotency_key' => ! empty($data['idempotency_key']) ? hash('sha256', $request->user()->id.$data['idempotency_key']) : null,
        ]);
        $this->audit->user($request->user(), 'export.requested', $job, ['format' => $job->format, 'categories' => $categories, 'skipped' => array_values(array_diff($requested, $categories))], $client->id);

        // Exports without attachments are generated immediately; archives with files run in the background.
        if ($job->include_attachments) {
            RunExport::dispatch($job->id);
        } else {
            RunExport::dispatchSync($job->id);
        }

        return response()->json(['data' => $this->present($job->refresh()->load('files', 'client:id,company_name'))], 201);
    }

    public function show(Request $request, ExportJob $export): JsonResponse
    {
        $this->authorizeJob($request, $export);

        return response()->json(['data' => $this->present($export->load('files', 'client:id,company_name', 'requester:id,name'))]);
    }

    public function destroy(Request $request, ExportJob $export): JsonResponse
    {
        $this->authorizeJob($request, $export);
        foreach ($export->files as $file) {
            Storage::disk($file->disk)->delete($file->path);
        }
        $export->delete();
        $this->audit->user($request->user(), 'export.deleted', $export, [], $export->client_id);

        return response()->json(['data' => ['ok' => true]]);
    }

    private function authorizeJob(Request $request, ExportJob $export): void
    {
        $user = $request->user();
        abort_unless($export->requested_by === $user->id || $user->hasPermission('exports.manage'), 404);
    }

    /**
     * Issue a short-lived signed download URL. Each download is audited.
     */
    public function downloadUrl(Request $request, ExportJob $export, ExportFile $file): JsonResponse
    {
        $this->authorizeJob($request, $export);
        abort_unless($file->export_job_id === $export->id, 404);
        abort_if($export->expires_at && $export->expires_at->isPast(), 410, 'This export has expired. Generate a new one.');

        return response()->json(['data' => ['url' => URL::temporarySignedRoute('exports.signed', now()->addMinutes(5), ['file' => $file->id], absolute: false)]]);
    }

    public function signed(Request $request, ExportFile $file): StreamedResponse
    {
        $job = $file->exportJob;
        abort_if($job->expires_at && $job->expires_at->isPast(), 410);
        $file->increment('download_count');
        $this->audit->system('export.downloaded', $job, ['file' => $file->filename], $job->client_id);

        return Storage::disk($file->disk)->download($file->path, $file->filename, [
            'Content-Type' => $file->mime_type,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function present(ExportJob $job): array
    {
        return [
            'id' => $job->id,
            'client' => $job->client ? ['id' => $job->client->id, 'company_name' => $job->client->company_name] : null,
            'requested_by' => $job->requester?->name,
            'format' => $job->format,
            'department' => $job->department,
            'categories' => $job->categories,
            'include_internal_notes' => $job->include_internal_notes,
            'include_attachments' => $job->include_attachments,
            'status' => $job->status,
            'error' => $job->error,
            'created_at' => $job->created_at?->toIso8601String(),
            'completed_at' => $job->completed_at?->toIso8601String(),
            'expires_at' => $job->expires_at?->toIso8601String(),
            'files' => $job->files->map(fn ($f) => ['id' => $f->id, 'filename' => $f->filename, 'size' => $f->size, 'mime_type' => $f->mime_type, 'download_count' => $f->download_count]),
        ];
    }
}
