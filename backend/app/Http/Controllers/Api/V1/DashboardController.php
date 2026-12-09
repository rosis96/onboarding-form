<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\CalendarConnection;
use App\Models\ClarificationRequest;
use App\Models\Client;
use App\Models\ClientFormInstance;
use App\Models\ClientReadinessItem;
use App\Models\InternalNote;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Dashboard metrics computed from real records only. Every query is scoped to the clients the user can see.
 */
class DashboardController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $data = $request->validate([
            'range' => ['nullable', Rule::in(['7d', '30d', '90d', '365d', 'all'])],
            'account_manager_id' => ['nullable', 'string'],
            'status' => ['nullable', Rule::in(Client::STATUSES)],
            'department' => ['nullable', 'string', 'max:50'],
            'form_status' => ['nullable', Rule::in(['not_started', 'in_progress', 'submitted', 'changes_requested', 'approved'])],
        ]);
        $user = $request->user();
        $since = match ($data['range'] ?? '30d') {
            '7d' => CarbonImmutable::now()->subDays(7),
            '90d' => CarbonImmutable::now()->subDays(90),
            '365d' => CarbonImmutable::now()->subDays(365),
            'all' => null,
            default => CarbonImmutable::now()->subDays(30),
        };

        $clients = Client::visibleTo($user)
            ->when($data['account_manager_id'] ?? null, fn ($q, $id) => $q->where('account_manager_id', $id))
            ->when($data['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->when($data['form_status'] ?? null, fn ($q, $status) => $q->whereHas('formInstances', fn ($f) => $f->where('status', $status)))
            ->when($data['department'] ?? null, fn ($q, $dept) => $q->whereHas('readinessItems', fn ($r) => $r->where('department', $dept)->whereNotIn('status', ['complete', 'not_applicable'])));
        $clientIds = (clone $clients)->select('id');

        $statusCounts = (clone $clients)->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');
        $forms = ClientFormInstance::whereIn('client_id', $clientIds);

        $submissionsByDay = ClientFormInstance::whereIn('client_id', $clientIds)
            ->whereNotNull('submitted_at')
            ->when($since, fn ($q) => $q->where('submitted_at', '>=', $since))
            ->selectRaw('DATE(submitted_at) as day, kind, count(*) as total')
            ->groupBy('day', 'kind')->orderBy('day')->get();

        $avgCompletion = ClientFormInstance::whereIn('client_id', $clientIds)
            ->whereNotNull('submitted_at')->whereNotNull('started_at')
            ->when($since, fn ($q) => $q->where('submitted_at', '>=', $since))
            ->selectRaw('kind, AVG(TIMESTAMPDIFF(HOUR, started_at, submitted_at)) as hours')
            ->groupBy('kind')->pluck('hours', 'kind')->map(fn ($h) => $h === null ? null : round((float) $h, 1));

        $blocking = ClientReadinessItem::whereIn('client_id', $clientIds)->where('is_blocking', true)->whereNotIn('status', ['complete', 'not_applicable'])
            ->selectRaw('label, count(*) as total')->groupBy('label')->orderByDesc('total')->limit(8)->get();

        $needsAttention = (clone $clients)
            ->where(function ($q) {
                $q->whereIn('status', ['awaiting_review', 'changes_requested', 'onboarding_submitted', 'infrastructure_submitted'])
                    ->orWhere(fn ($inner) => $inner->whereIn('status', ['onboarding_in_progress', 'infrastructure_in_progress', 'not_started'])->where('last_activity_at', '<', now()->subDays(7)));
            })
            ->with('accountManager:id,name')
            ->orderBy('last_activity_at')->limit(10)
            ->get(['id', 'company_name', 'reference', 'status', 'last_activity_at', 'account_manager_id', 'onboarding_progress', 'infrastructure_progress', 'readiness_progress']);

        return response()->json(['data' => [
            'totals' => [
                'clients' => (clone $clients)->count(),
                'new_clients' => (clone $clients)->when($since, fn ($q) => $q->where('created_at', '>=', $since))->count(),
                'awaiting_review' => (clone $forms)->where('status', 'submitted')->count(),
                'changes_requested' => (clone $forms)->where('status', 'changes_requested')->count(),
                'open_clarifications' => ClarificationRequest::whereIn('client_id', $clientIds)->where('status', 'open')->count(),
                'ready_for_launch' => (int) ($statusCounts['ready_for_launch'] ?? 0),
                'active' => (int) ($statusCounts['active'] ?? 0),
            ],
            'status_counts' => $statusCounts,
            'connected_calendars' => CalendarConnection::whereIn('client_id', $clientIds)->where('status', 'connected')->where('is_verified', true)->count(),
            'recent_submissions' => ClientFormInstance::whereIn('client_id', $clientIds)->whereNotNull('submitted_at')->with('client:id,company_name')
                ->latest('submitted_at')->limit(8)->get(['id', 'client_id', 'kind', 'status', 'submitted_at']),
            'pending_clarifications' => ClarificationRequest::whereIn('client_id', $clientIds)->whereIn('status', ['open', 'responded'])->with('client:id,company_name')
                ->latest()->limit(8)->get(['id', 'client_id', 'field_label', 'message', 'status', 'created_at']),
            'upcoming_deadlines' => InternalNote::whereIn('client_id', $clientIds)->where('is_task', true)->whereNull('completed_at')->whereNotNull('due_at')
                ->with('client:id,company_name')->orderBy('due_at')->limit(8)->get(['id', 'client_id', 'title', 'body', 'due_at', 'department']),
            'readiness_overview' => [
                'average' => (int) round((float) (clone $clients)->avg('readiness_progress')),
                'ready' => (clone $clients)->where('readiness_progress', 100)->count(),
            ],
            'form_status' => [
                'onboarding' => (clone $forms)->where('kind', 'onboarding')->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status'),
                'infrastructure' => (clone $forms)->where('kind', 'infrastructure')->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status'),
            ],
            'submissions_by_day' => $submissionsByDay,
            'average_completion_hours' => $avgCompletion,
            'common_blockers' => $blocking,
            'needs_attention' => $needsAttention,
            'recent_activity' => AuditLog::whereIn('client_id', $clientIds)
                ->whereIn('action', ['form.submitted', 'form.clarification_submitted', 'submission.approved', 'submission.clarification_requested', 'submission.reopened', 'client.created', 'calendar.test_passed', 'blocklist.imported', 'client.archived'])
                ->with('client:id,company_name')
                ->latest('created_at')->limit(15)->get(['id', 'actor_type', 'actor_label', 'action', 'client_id', 'resource_type', 'created_at']),
            'range' => $data['range'] ?? '30d',
        ]]);
    }
}
