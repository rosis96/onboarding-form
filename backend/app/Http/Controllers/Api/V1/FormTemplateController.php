<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\ConflictException;
use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientFormInstance;
use App\Models\FormTemplate;
use App\Models\FormTemplateVersion;
use App\Models\ReplyScenarioTemplate;
use App\Services\AuditLogger;
use App\Services\Forms\FieldTypes;
use App\Services\Forms\FormSchemaManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class FormTemplateController extends Controller
{
    public function __construct(private readonly FormSchemaManager $manager, private readonly AuditLogger $audit) {}

    /**
     * @return array<string, mixed>
     */
    private function presentVersion(?FormTemplateVersion $version, bool $withSchema = false): ?array
    {
        if (! $version) {
            return null;
        }

        return [
            'id' => $version->id,
            'version_number' => $version->version_number,
            'status' => $version->status,
            'client_id' => $version->client_id,
            'notes' => $version->notes,
            'published_at' => $version->published_at?->toIso8601String(),
            'created_at' => $version->created_at?->toIso8601String(),
            'updated_at' => $version->updated_at?->toIso8601String(),
            'instances_count' => $version->instances_count,
            'schema' => $withSchema ? $version->schema : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function present(FormTemplate $template, bool $full = false): array
    {
        $draft = $template->draftVersion();

        return [
            'id' => $template->id,
            'name' => $template->name,
            'slug' => $template->slug,
            'kind' => $template->kind,
            'description' => $template->description,
            'status' => $template->status,
            'is_default' => $template->is_default,
            'published_version' => $this->presentVersion($template->publishedVersion, $full),
            'draft_version' => $this->presentVersion($draft, $full),
            'instances_count' => ClientFormInstance::where('form_template_id', $template->id)->count(),
            'updated_at' => $template->updated_at?->toIso8601String(),
        ];
    }

    public function index(Request $request): JsonResponse
    {
        $query = FormTemplate::with('publishedVersion')->orderBy('kind')->orderBy('name');
        if ($request->filled('kind')) {
            $query->where('kind', $request->string('kind'));
        }
        $query->where('status', $request->input('status', 'active'));

        return response()->json(['data' => $query->get()->map(fn ($t) => $this->present($t))]);
    }

    public function meta(): JsonResponse
    {
        return response()->json(['data' => [
            'field_types' => FieldTypes::ALL,
            'operators' => FieldTypes::OPERATORS,
            'scenario_templates' => ReplyScenarioTemplate::where('is_active', true)->orderBy('kind')->orderBy('position')->get(),
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'kind' => ['required', 'in:'.implode(',', FormTemplate::KINDS)],
            'description' => ['nullable', 'string', 'max:2000'],
            'schema' => ['nullable', 'array'],
        ]);

        $schema = $data['schema'] ?? ['sections' => [['key' => 'section_1', 'title' => 'Section 1', 'fields' => [
            ['key' => 'intro', 'type' => 'info', 'label' => 'Welcome', 'settings' => ['content' => 'Describe this section.']],
        ]]]];
        $template = $this->manager->createTemplate($data['name'], $data['kind'], $schema, $request->user(), $data['description'] ?? null);

        return response()->json(['data' => $this->present($template, true)], 201);
    }

    public function show(FormTemplate $template): JsonResponse
    {
        return response()->json(['data' => $this->present($template, true) + [
            'versions' => $template->versions()->whereNull('client_id')->withCount('instances')->orderByDesc('version_number')->get()
                ->map(fn ($v) => $this->presentVersion($v)),
            'client_overrides' => $template->versions()->whereNotNull('client_id')->with('client:id,company_name')->orderByDesc('created_at')->get()
                ->map(fn ($v) => $this->presentVersion($v) + ['client' => $v->client ? ['id' => $v->client->id, 'company_name' => $v->client->company_name] : null]),
        ]]);
    }

    public function update(Request $request, FormTemplate $template): JsonResponse
    {
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'is_default' => ['sometimes', 'boolean'],
            'status' => ['sometimes', 'in:active,archived'],
        ]);

        if (($data['is_default'] ?? false) === true) {
            abort_unless($template->published_version_id, 422, 'Publish the template before making it the default.');
            FormTemplate::where('kind', $template->kind)->update(['is_default' => false]);
        }
        if (($data['status'] ?? null) === 'archived') {
            abort_if($template->is_default, 422, 'Choose another default template before archiving this one.');
            $data['archived_at'] = now();
        }
        $template->fill($data)->save();
        $this->audit->user($request->user(), 'form_template.updated', $template, array_keys($data));

        return response()->json(['data' => $this->present($template->refresh(), true)]);
    }

    public function saveDraft(Request $request, FormTemplate $template): JsonResponse
    {
        $data = $request->validate(['schema' => ['required', 'array'], 'base_updated_at' => ['nullable', 'string']]);
        $draft = $this->manager->draftFor($template, $request->user());

        if (! empty($data['base_updated_at']) && $draft->updated_at && $draft->updated_at->toIso8601String() !== $data['base_updated_at']) {
            throw new ConflictException('Another administrator saved this draft. Reload before saving again.');
        }
        $this->manager->saveDraft($draft, $data['schema'], $request->user());

        return response()->json(['data' => $this->present($template->refresh(), true)]);
    }

    public function discardDraft(Request $request, FormTemplate $template): JsonResponse
    {
        $draft = $template->draftVersion();
        abort_unless($draft && $template->published_version_id, 422, 'There is no draft to discard, or this template has never been published.');
        $draft->delete();
        $this->audit->user($request->user(), 'form_template.draft_discarded', $template);

        return response()->json(['data' => $this->present($template->refresh(), true)]);
    }

    public function publish(Request $request, FormTemplate $template): JsonResponse
    {
        $data = $request->validate(['notes' => ['nullable', 'string', 'max:2000']]);
        $draft = $template->draftVersion();
        abort_unless($draft, 422, 'There are no unpublished changes.');
        $this->manager->publish($draft, $request->user(), $data['notes'] ?? null);

        return response()->json(['data' => $this->present($template->refresh(), true)]);
    }

    public function duplicate(Request $request, FormTemplate $template): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:255']]);
        $copy = $this->manager->duplicate($template, $data['name'], $request->user());

        return response()->json(['data' => $this->present($copy, true)], 201);
    }

    public function versions(FormTemplate $template): JsonResponse
    {
        return response()->json(['data' => $template->versions()->withCount('instances')->orderByDesc('created_at')->get()->map(fn ($v) => $this->presentVersion($v))]);
    }

    public function version(FormTemplate $template, FormTemplateVersion $version): JsonResponse
    {
        abort_unless($version->form_template_id === $template->id, 404);

        return response()->json(['data' => $this->presentVersion($version, true)]);
    }

    public function preview(Request $request, FormTemplate $template): JsonResponse
    {
        $data = $request->validate(['schema' => ['required', 'array']]);

        return response()->json(['data' => [
            'schema' => $this->manager->normalize($data['schema'], $template->kind),
            'scenario_templates' => ReplyScenarioTemplate::where('is_active', true)->orderBy('position')->get(),
        ]]);
    }

    // ------------------------------------------------------------------
    // Client-specific overrides & migrations
    // ------------------------------------------------------------------

    private function instanceFor(Client $client, string $kind): ClientFormInstance
    {
        Gate::authorize('update-client', $client);

        return $client->formInstances()->where('kind', $kind)->firstOrFail();
    }

    public function createOverride(Request $request, Client $client, string $kind): JsonResponse
    {
        $instance = $this->instanceFor($client, $kind);
        $draft = $this->manager->clientOverrideDraft($instance->template, $client, $request->user());

        return response()->json(['data' => $this->presentVersion($draft, true) + ['template_id' => $instance->form_template_id]], 201);
    }

    public function saveOverride(Request $request, Client $client, FormTemplateVersion $version): JsonResponse
    {
        Gate::authorize('update-client', $client);
        abort_unless($version->client_id === $client->id, 404);
        $data = $request->validate(['schema' => ['required', 'array']]);

        return response()->json(['data' => $this->presentVersion($this->manager->saveDraft($version, $data['schema'], $request->user()), true)]);
    }

    public function publishOverride(Request $request, Client $client, FormTemplateVersion $version): JsonResponse
    {
        Gate::authorize('update-client', $client);
        abort_unless($version->client_id === $client->id, 404);

        return response()->json(['data' => $this->presentVersion($this->manager->publish($version, $request->user()), true)]);
    }

    public function migrationPreview(Request $request, Client $client, string $kind): JsonResponse
    {
        $instance = $this->instanceFor($client, $kind);
        $target = $this->targetVersion($request, $instance);

        return response()->json(['data' => collect($this->manager->migrationPreview($instance, $target))->except('mapped_answers')->all() + [
            'current_version' => $this->presentVersion($instance->templateVersion),
            'target_version' => $this->presentVersion($target),
        ]]);
    }

    public function migrate(Request $request, Client $client, string $kind): JsonResponse
    {
        $instance = $this->instanceFor($client, $kind);
        $target = $this->targetVersion($request, $instance);
        $this->manager->migrateInstance($instance, $target, $request->user());

        return response()->json(['data' => ['ok' => true, 'version' => $this->presentVersion($target)]]);
    }

    private function targetVersion(Request $request, ClientFormInstance $instance): FormTemplateVersion
    {
        $request->validate(['version_id' => ['required', 'string']]);
        $target = FormTemplateVersion::where('form_template_id', $instance->form_template_id)
            ->whereKey($request->string('version_id'))->where('status', 'published')
            ->where(fn ($q) => $q->whereNull('client_id')->orWhere('client_id', $instance->client_id))
            ->first();
        if (! $target) {
            throw ValidationException::withMessages(['version_id' => 'Choose a published version of this template.']);
        }

        return $target;
    }
}
