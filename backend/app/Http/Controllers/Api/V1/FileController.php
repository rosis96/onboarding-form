<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CaseStudy;
use App\Models\Client;
use App\Models\ClientFaq;
use App\Models\ClientReplyScenario;
use App\Models\FileRelationship;
use App\Models\IcpProfile;
use App\Models\SenderProfile;
use App\Models\Service;
use App\Models\UploadedFile;
use App\Services\AuditLogger;
use App\Services\Files\FileService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class FileController extends Controller
{
    private const RELATED_TYPES = [
        'service' => Service::class,
        'case_study' => CaseStudy::class,
        'faq' => ClientFaq::class,
        'reply_scenario' => ClientReplyScenario::class,
        'sender_profile' => SenderProfile::class,
        'icp_profile' => IcpProfile::class,
    ];

    public function __construct(private readonly FileService $files, private readonly AuditLogger $audit) {}

    private function scoped(Client $client, UploadedFile $file): UploadedFile
    {
        abort_unless($file->client_id === $client->id, 404);

        return $file;
    }

    public function index(Request $request, Client $client): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'view']);
        $query = UploadedFile::where('client_id', $client->id)->with('relationships');
        if ($request->boolean('archived')) {
            $query->onlyTrashed();
        }
        if ($search = $request->string('search')->trim()->value()) {
            $query->where('display_name', 'like', "%{$search}%");
        }
        foreach (['category', 'status', 'extension'] as $filter) {
            if ($request->filled($filter)) {
                $query->whereIn($filter, (array) $request->input($filter));
            }
        }
        if ($request->filled('related_type') && $request->filled('related_id')) {
            $query->whereHas('relationships', fn ($q) => $q->where('related_type', $request->string('related_type'))->where('related_id', $request->string('related_id')));
        }
        $page = $query->latest()->paginate(min(100, $request->integer('per_page', 30)));

        return response()->json([
            'data' => collect($page->items())->map(fn (UploadedFile $f) => $this->files->present($f) + [
                'links' => $f->relationships->map(fn ($r) => ['type' => $r->related_type, 'id' => $r->related_id, 'purpose' => $r->purpose]),
            ]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'categories' => FileService::CATEGORIES],
        ]);
    }

    /**
     * Files across all visible clients.
     */
    public function global(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasPermission('files.view'), 403, 'You do not have permission to view files.');
        $query = UploadedFile::whereIn('client_id', Client::visibleTo($request->user())->select('id'))->with('client:id,company_name');
        if ($search = $request->string('search')->trim()->value()) {
            $query->where('display_name', 'like', "%{$search}%");
        }
        foreach (['category', 'status'] as $filter) {
            if ($request->filled($filter)) {
                $query->whereIn($filter, (array) $request->input($filter));
            }
        }
        $page = $query->latest()->paginate(min(100, $request->integer('per_page', 30)));

        return response()->json([
            'data' => collect($page->items())->map(fn (UploadedFile $f) => $this->files->present($f, false) + ['client' => $f->client ? ['id' => $f->client->id, 'company_name' => $f->client->company_name] : null]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'categories' => FileService::CATEGORIES],
        ]);
    }

    public function store(Request $request, Client $client): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'manage']);
        $data = $request->validate([
            'files' => ['required', 'array', 'max:20'],
            'files.*' => ['file'],
            'category' => ['nullable', Rule::in(FileService::CATEGORIES)],
            'related_type' => ['nullable', Rule::in(array_keys(self::RELATED_TYPES))],
            'related_id' => ['nullable', 'string', 'max:26'],
        ]);

        $stored = [];
        foreach ($request->file('files') as $upload) {
            $file = $this->files->store($upload, $client, $data['category'] ?? 'general', 'user', $request->user()->id);
            if (! empty($data['related_type']) && ! empty($data['related_id'])) {
                $this->link($client, $file, $data['related_type'], $data['related_id']);
            }
            $this->audit->user($request->user(), 'file.uploaded', $file, ['name' => $file->display_name, 'category' => $file->category]);
            $stored[] = $this->files->present($file);
        }

        return response()->json(['data' => $stored], 201);
    }

    public function update(Request $request, Client $client, UploadedFile $file): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'manage']);
        $this->scoped($client, $file);
        $data = $request->validate([
            'display_name' => ['sometimes', 'string', 'max:200'],
            'category' => ['sometimes', Rule::in(FileService::CATEGORIES)],
            'link' => ['sometimes', 'array'],
            'link.type' => ['required_with:link', Rule::in(array_keys(self::RELATED_TYPES))],
            'link.id' => ['required_with:link', 'string', 'max:26'],
            'unlink' => ['sometimes', 'array'],
            'unlink.type' => ['required_with:unlink', 'string'],
            'unlink.id' => ['required_with:unlink', 'string'],
        ]);

        if (isset($data['display_name'])) {
            $file->display_name = $this->files->safeDisplayName($data['display_name']);
        }
        if (isset($data['category'])) {
            $file->category = $data['category'];
        }
        $file->save();
        if (isset($data['link'])) {
            $this->link($client, $file, $data['link']['type'], $data['link']['id']);
        }
        if (isset($data['unlink'])) {
            FileRelationship::where('uploaded_file_id', $file->id)->where('related_type', $data['unlink']['type'])->where('related_id', $data['unlink']['id'])->delete();
        }
        $this->audit->user($request->user(), 'file.updated', $file, array_keys($data));

        return response()->json(['data' => $this->files->present($file->load('relationships'))]);
    }

    private function link(Client $client, UploadedFile $file, string $type, string $id): void
    {
        $class = self::RELATED_TYPES[$type];
        abort_unless($class::where('client_id', $client->id)->whereKey($id)->exists(), 422, 'The linked record does not belong to this client.');
        FileRelationship::firstOrCreate(
            ['uploaded_file_id' => $file->id, 'related_type' => $type, 'related_id' => $id],
            ['client_id' => $client->id],
        );
    }

    public function replace(Request $request, Client $client, UploadedFile $file): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'manage']);
        $this->scoped($client, $file);
        $request->validate(['file' => ['required', 'file']]);
        $new = $this->files->replace($file, $request->file('file'), 'user', $request->user()->id);
        $this->audit->user($request->user(), 'file.replaced', $new, ['previous' => $file->id]);

        return response()->json(['data' => $this->files->present($new)]);
    }

    public function archive(Request $request, Client $client, UploadedFile $file): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'manage']);
        $this->scoped($client, $file);
        $file->forceFill(['archived_at' => now()])->save();
        $file->delete();
        $this->audit->user($request->user(), 'file.archived', $file);

        return response()->json(['data' => ['ok' => true]]);
    }

    public function restore(Request $request, Client $client, string $file): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'manage']);
        $model = UploadedFile::onlyTrashed()->where('client_id', $client->id)->findOrFail($file);
        $model->restore();
        $model->forceFill(['archived_at' => null])->save();
        $this->audit->user($request->user(), 'file.restored', $model);

        return response()->json(['data' => $this->files->present($model)]);
    }

    /**
     * Permanently delete a file (contents and metadata). Requires explicit confirmation.
     */
    public function destroy(Request $request, Client $client, string $file): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'manage']);
        $request->validate(['confirm' => ['accepted']]);
        $model = UploadedFile::withTrashed()->where('client_id', $client->id)->findOrFail($file);
        Storage::disk($model->disk)->delete($model->path);
        FileRelationship::where('uploaded_file_id', $model->id)->delete();
        $this->audit->user($request->user(), 'file.deleted', $model, ['name' => $model->display_name]);
        $model->forceDelete();

        return response()->json(['data' => ['ok' => true]]);
    }

    /**
     * Issue a short-lived signed URL (downloads are audited).
     */
    public function downloadUrl(Request $request, Client $client, UploadedFile $file): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'files', 'view']);
        $this->scoped($client, $file);
        abort_if($file->status === 'quarantined', 423, 'This file is quarantined.');
        $this->audit->user($request->user(), 'file.downloaded', $file, ['name' => $file->display_name, 'category' => $file->category]);

        return response()->json(['data' => ['url' => $this->files->temporaryUrl($file, $request->boolean('inline'))]]);
    }

    public function signed(Request $request, UploadedFile $file): StreamedResponse
    {
        return $this->files->download($file, $request->boolean('inline'));
    }
}
