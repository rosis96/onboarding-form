<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CalendarConnection;
use App\Models\CalendarEventType;
use App\Models\Client;
use App\Models\IntegrationWebhookEvent;
use App\Services\AuditLogger;
use App\Services\Calendar\CalendarService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class CalendarController extends Controller
{
    public function __construct(private readonly CalendarService $calendars, private readonly AuditLogger $audit) {}

    /**
     * @return array{type: string, id: string|null, label: string|null}
     */
    private function actor(Request $request): array
    {
        return ['type' => 'user', 'id' => $request->user()->id, 'label' => $request->user()->name];
    }

    private function scoped(Client $client, CalendarConnection $connection, string $action = 'manage'): void
    {
        abort_unless($connection->client_id === $client->id, 404);
        Gate::authorize('client-area', [$client, 'calendars', $action]);
    }

    public function index(Client $client): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'calendars', 'view']);

        return response()->json([
            'data' => $client->calendarConnections()->orderBy('priority')->get()->map(fn ($c) => $this->calendars->present($c)),
            'meta' => ['providers' => $this->calendars->availability()],
        ]);
    }

    /**
     * Calendar connections across all visible clients.
     */
    public function global(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasPermission('calendars.view'), 403, 'You do not have permission to view calendars.');
        $query = CalendarConnection::whereIn('client_id', Client::visibleTo($request->user())->select('id'))->with('client:id,company_name');
        foreach (['status', 'provider'] as $filter) {
            if ($request->filled($filter)) {
                $query->whereIn($filter, (array) $request->input($filter));
            }
        }
        $page = $query->latest()->paginate(min(100, $request->integer('per_page', 30)));

        return response()->json([
            'data' => collect($page->items())->map(fn (CalendarConnection $c) => $this->calendars->present($c) + ['client' => ['id' => $c->client->id, 'company_name' => $c->client->company_name]]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'providers' => $this->calendars->availability()],
        ]);
    }

    public function store(Request $request, Client $client): JsonResponse
    {
        Gate::authorize('client-area', [$client, 'calendars', 'manage']);
        $data = $request->validate($this->rules(true));
        $connection = $this->calendars->create($client, $data['provider'], $data, $this->actor($request));

        return response()->json(['data' => $this->calendars->present($connection)], 201);
    }

    public function update(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);
        $data = $request->validate($this->rules(false));
        $urlChanged = array_key_exists('booking_url', $data) && $data['booking_url'] !== $connection->booking_url;
        $connection->fill(array_intersect_key($data, array_flip(['display_name', 'account_owner', 'booking_url', 'priority', 'meeting_host_id', 'backup_host_id', 'service_ids', 'icp_profile_ids', 'is_enabled', 'is_test'])))->save();
        $this->audit->user($request->user(), 'calendar.updated', $connection, array_keys($data), $client->id);
        if ($connection->provider === 'manual' && $urlChanged) {
            $this->calendars->test($connection, $this->actor($request));
        }

        return response()->json(['data' => $this->calendars->present($connection->refresh())]);
    }

    /**
     * @return array<string, mixed>
     */
    private function rules(bool $creating): array
    {
        $owned = fn (string $table) => ['nullable', 'string', Rule::exists($table, 'id')];

        return [
            'provider' => [$creating ? 'required' : 'prohibited', Rule::in(CalendarService::PROVIDERS)],
            'display_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'account_owner' => ['sometimes', 'nullable', 'string', 'max:255'],
            'booking_url' => ['sometimes', 'nullable', 'url:https', 'max:1000'],
            'priority' => ['sometimes', 'integer', 'min:0', 'max:10000'],
            'meeting_host_id' => $owned('meeting_hosts'),
            'backup_host_id' => $owned('meeting_hosts'),
            'service_ids' => ['sometimes', 'array'], 'service_ids.*' => ['string'],
            'icp_profile_ids' => ['sometimes', 'array'], 'icp_profile_ids.*' => ['string'],
            'is_enabled' => ['sometimes', 'boolean'],
            'is_test' => ['sometimes', 'boolean'],
        ];
    }

    public function connect(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);
        $url = $this->calendars->startOAuth($connection, "/admin/clients/{$client->id}/calendars");
        $this->audit->user($request->user(), 'calendar.oauth_started', $connection, ['provider' => $connection->provider], $client->id);

        return response()->json(['data' => ['authorization_url' => $url]]);
    }

    public function token(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);
        $data = $request->validate(['token' => ['required', 'string', 'min:20', 'max:4000']]);
        $result = $this->calendars->storePersonalToken($connection, $data['token'], $this->actor($request));

        return response()->json(['data' => $this->calendars->present($connection->refresh()), 'result' => $result], $result['ok'] ? 200 : 422);
    }

    public function test(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);
        $result = $this->calendars->test($connection, $this->actor($request));

        return response()->json(['data' => $this->calendars->present($connection->refresh()), 'result' => $result]);
    }

    public function sync(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);
        $result = $this->calendars->sync($connection, $this->actor($request));

        return response()->json(['data' => $this->calendars->present($connection->refresh()), 'result' => $result], $result['ok'] ? 200 : 422);
    }

    public function disconnect(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);

        return response()->json(['data' => $this->calendars->present($this->calendars->disconnect($connection, $this->actor($request)))]);
    }

    public function destroy(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);
        $this->calendars->disconnect($connection, $this->actor($request));
        $connection->delete();
        $this->audit->user($request->user(), 'calendar.deleted', $connection, [], $client->id);

        return response()->json(['data' => ['ok' => true]]);
    }

    public function selectEventTypes(Request $request, Client $client, CalendarConnection $connection): JsonResponse
    {
        $this->scoped($client, $connection);
        $data = $request->validate(['ids' => ['present', 'array'], 'ids.*' => ['string']]);
        CalendarEventType::where('calendar_connection_id', $connection->id)->update(['is_selected' => false]);
        CalendarEventType::where('calendar_connection_id', $connection->id)->whereIn('id', $data['ids'])->update(['is_selected' => true]);
        $this->audit->user($request->user(), 'calendar.event_types_selected', $connection, ['count' => count($data['ids'])], $client->id);

        return response()->json(['data' => $this->calendars->present($connection->refresh())]);
    }

    /**
     * OAuth redirect target (browser navigation). Sends the user back to the page that started the flow.
     */
    public function callback(Request $request, string $provider): RedirectResponse
    {
        $path = $this->calendars->handleCallback($provider, $request->query('state'), $request->query('code'), $request->query('error'));

        return redirect()->away(rtrim((string) config('app.frontend_url'), '/').$path);
    }

    /**
     * Calendly webhook receiver. Signature-verified and de-duplicated; events are recorded for auditing.
     */
    public function calendlyWebhook(Request $request): JsonResponse
    {
        $payload = $request->getContent();
        $valid = $this->calendars->verifyCalendlySignature((string) $request->header('Calendly-Webhook-Signature'), $payload);
        if (! $valid) {
            return response()->json(['message' => 'Invalid signature.', 'code' => 'forbidden'], 403);
        }

        $body = json_decode($payload, true) ?: [];
        $eventId = (string) ($body['payload']['uri'] ?? $body['payload']['invitee']['uri'] ?? hash('sha256', $payload));
        $ownerUri = $body['payload']['scheduled_event']['event_memberships'][0]['user'] ?? null;
        $clientId = $ownerUri ? CalendarConnection::where('provider', 'calendly')->where('external_account_id', $ownerUri)->value('client_id') : null;

        $event = IntegrationWebhookEvent::firstOrCreate(
            ['provider' => 'calendly', 'event_id' => mb_substr($body['event'] ?? 'event', 0, 40).':'.mb_substr($eventId, 0, 140)],
            [
                'event_type' => $body['event'] ?? null,
                'client_id' => $clientId,
                'payload' => [
                    'event' => $body['event'] ?? null,
                    'created_at' => $body['created_at'] ?? null,
                    'scheduled_event' => [
                        'name' => $body['payload']['scheduled_event']['name'] ?? null,
                        'start_time' => $body['payload']['scheduled_event']['start_time'] ?? null,
                        'status' => $body['payload']['scheduled_event']['status'] ?? null,
                    ],
                ],
                'signature_valid' => true,
                'processed_at' => now(),
            ],
        );

        return response()->json(['data' => ['received' => true, 'duplicate' => ! $event->wasRecentlyCreated]]);
    }
}
