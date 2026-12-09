<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientAccessLink;
use App\Notifications\ClientFormInvitation;
use App\Services\AccessLinkService;
use App\Services\AuditLogger;
use App\Services\NotificationDispatcher;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

class AccessLinkController extends Controller
{
    public function __construct(private readonly AccessLinkService $links, private readonly AuditLogger $audit) {}

    private function authorizeLinks(Client $client): void
    {
        Gate::authorize('client-permission', [$client, 'clients.links.manage']);
    }

    private function scoped(Client $client, ClientAccessLink $link): ClientAccessLink
    {
        abort_unless($link->client_id === $client->id, 404);

        return $link;
    }

    /**
     * @return array<string, mixed>
     */
    private function present(ClientAccessLink $link): array
    {
        $instance = $link->formInstance;

        return [
            'id' => $link->id,
            'kind' => $link->kind,
            'status' => $link->effectiveStatus(),
            'token_hint' => '…'.$link->token_hint,
            'require_otp' => $link->require_otp,
            'expires_at' => $link->expires_at?->toIso8601String(),
            'last_accessed_at' => $link->last_accessed_at?->toIso8601String(),
            'access_count' => $link->access_count,
            'last_sent_at' => $link->last_sent_at?->toIso8601String(),
            'revoked_at' => $link->revoked_at?->toIso8601String(),
            'created_at' => $link->created_at?->toIso8601String(),
            'form' => $instance ? ['id' => $instance->id, 'status' => $instance->status, 'progress' => $instance->progress, 'submitted_at' => $instance->submitted_at?->toIso8601String()] : null,
        ];
    }

    public function index(Client $client): JsonResponse
    {
        Gate::authorize('view-client', $client);

        return response()->json(['data' => $client->accessLinks()->with('formInstance')->latest()->get()->map(fn ($l) => $this->present($l))]);
    }

    public function store(Request $request, Client $client): JsonResponse
    {
        $this->authorizeLinks($client);
        $data = $request->validate([
            'kind' => ['required', 'in:onboarding,infrastructure'],
            'expires_at' => ['nullable', 'date', 'after:now'],
            'require_otp' => ['sometimes', 'boolean'],
        ]);

        $instance = $client->formInstances()->where('kind', $data['kind'])->firstOrFail();
        // A form has one active link at a time; older links are revoked.
        foreach ($instance->accessLinks()->where('status', 'active')->get() as $existing) {
            $this->links->revoke($existing, $request->user(), 'replaced');
        }
        $created = $this->links->create($instance, $request->user(), $data['expires_at'] ?? null, (bool) ($data['require_otp'] ?? false));

        return response()->json(['data' => $this->present($created['link']) + ['url' => $created['url']]], 201);
    }

    public function regenerate(Request $request, Client $client, ClientAccessLink $link): JsonResponse
    {
        $this->authorizeLinks($client);
        $created = $this->links->regenerate($this->scoped($client, $link), $request->user());

        return response()->json(['data' => $this->present($created['link']) + ['url' => $created['url']]], 201);
    }

    public function revoke(Request $request, Client $client, ClientAccessLink $link): JsonResponse
    {
        $this->authorizeLinks($client);
        $this->links->revoke($this->scoped($client, $link), $request->user());

        return response()->json(['data' => $this->present($link->refresh())]);
    }

    public function update(Request $request, Client $client, ClientAccessLink $link): JsonResponse
    {
        $this->authorizeLinks($client);
        $this->scoped($client, $link);
        $data = $request->validate([
            'enabled' => ['sometimes', 'boolean'],
            'expires_at' => ['sometimes', 'nullable', 'date', 'after:now'],
            'require_otp' => ['sometimes', 'boolean'],
        ]);

        if (array_key_exists('enabled', $data)) {
            $this->links->setEnabled($link, $data['enabled'], $request->user());
        }
        if (array_key_exists('expires_at', $data) || array_key_exists('require_otp', $data)) {
            $link->fill(array_intersect_key($data, array_flip(['expires_at', 'require_otp'])))->save();
            $this->audit->user($request->user(), 'access_link.updated', $link, $data);
        }

        return response()->json(['data' => $this->present($link->refresh())]);
    }

    public function reveal(Request $request, Client $client, ClientAccessLink $link): JsonResponse
    {
        $this->authorizeLinks($client);
        abort_unless($this->scoped($client, $link)->isUsable(), 422, 'This link is not active.');

        return response()->json(['data' => ['url' => $this->links->reveal($link, $request->user())]]);
    }

    public function send(Request $request, Client $client, ClientAccessLink $link, NotificationDispatcher $dispatcher): JsonResponse
    {
        $this->authorizeLinks($client);
        $this->scoped($client, $link);
        abort_unless($link->isUsable(), 422, 'This link is not active.');
        $data = $request->validate([
            'email' => ['nullable', 'email', 'max:254'],
            'name' => ['nullable', 'string', 'max:255'],
            'message' => ['nullable', 'string', 'max:2000'],
        ]);
        $email = $data['email'] ?? $client->primary_contact_email;
        abort_unless($email, 422, 'No recipient email is available. Add a primary contact email first.');

        $dispatcher->toEmail(
            $email,
            new ClientFormInvitation($link->kind, $this->links->url($link->kind, (string) $link->token_encrypted), $client->company_name, $data['name'] ?? $client->primary_contact_name, $data['message'] ?? null),
            'invite:'.$link->id.':'.Str::ulid(),
            $client,
        );
        $link->forceFill(['last_sent_at' => now()])->save();
        $this->audit->user($request->user(), 'access_link.sent', $link, ['email' => $email]);

        return response()->json(['data' => $this->present($link)]);
    }
}
