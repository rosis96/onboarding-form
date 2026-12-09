<?php

namespace App\Services;

use App\Models\ApprovedClaim;
use App\Models\CalendarConnection;
use App\Models\CaseStudy;
use App\Models\Client;
use App\Models\ClientReadinessItem;
use App\Models\ClientReplyScenario;
use App\Models\EmailInfrastructure;
use App\Models\IcpJobTitle;
use App\Models\IcpProfile;
use App\Models\MeetingQualificationRule;
use App\Models\MessagingProfile;
use App\Models\ReadinessChecklistTemplate;
use App\Models\ReplyHandlingSetting;
use App\Models\SenderProfile;
use App\Models\User;
use App\Models\ValueProposition;
use Illuminate\Validation\ValidationException;

/**
 * Campaign readiness is computed independently from form completion.
 *
 * Each checklist item has an automatic rule (evaluated against structured records) and an
 * optional manual status set by the team. The manual status wins when present.
 */
class ReadinessService
{
    public const RULES = [
        'manual' => 'Manual confirmation',
        'company_info' => 'Company information completed',
        'primary_contact' => 'Primary contact provided',
        'senders_approved' => 'At least one approved sender with authorization',
        'sender_photos' => 'Approved senders have profile pictures where permitted',
        'infrastructure_info' => 'Email provider and primary domain recorded',
        'services_defined' => 'At least one service defined',
        'icp_approved' => 'At least one approved ICP',
        'job_titles' => 'Target job titles recorded',
        'case_studies_reviewed' => 'No case studies awaiting review',
        'approved_claims' => 'At least one approved marketing claim',
        'value_prop_approved' => 'At least one approved value proposition',
        'messaging_completed' => 'Messaging preferences recorded',
        'reply_permissions' => 'Reply-handling permissions recorded',
        'critical_scenarios' => 'Essential reply scenarios approved',
        'calendar_method' => 'Working booking method configured',
        'qualification_approved' => 'Approved qualification criteria',
        'onboarding_approved' => 'Onboarding submission approved',
        'infrastructure_approved' => 'Infrastructure submission approved',
    ];

    public function initialize(Client $client, ?ReadinessChecklistTemplate $template = null): void
    {
        $template ??= ReadinessChecklistTemplate::where('is_default', true)->with('items')->first();
        if (! $template) {
            return;
        }

        foreach ($template->items()->orderBy('position')->get() as $item) {
            ClientReadinessItem::firstOrCreate(
                ['client_id' => $client->id, 'key' => $item->key],
                [
                    'readiness_checklist_item_id' => $item->id,
                    'label' => $item->label,
                    'department' => $item->department,
                    'is_blocking' => $item->is_blocking,
                    'rule' => $item->rule,
                    'position' => $item->position,
                ],
            );
        }

        $this->recalculate($client);
    }

    public function recalculate(Client $client): Client
    {
        $items = ClientReadinessItem::where('client_id', $client->id)->get();
        foreach ($items as $item) {
            [$passed, $detail] = $this->evaluate($client, $item->rule);
            $auto = $item->rule === 'manual' ? 'incomplete' : ($passed ? 'complete' : 'incomplete');
            $status = $item->manual_status ?? $auto;
            $item->forceFill([
                'auto_status' => $auto,
                'status' => $status,
                'detail' => $detail,
                'completed_at' => $status === 'complete' ? ($item->completed_at ?? now()) : null,
            ])->save();
        }

        $summary = $this->summarize($items->fresh());
        $client->forceFill(['readiness_progress' => $summary['percent']])->saveQuietly();

        return $client;
    }

    /**
     * @return array{0: bool, 1: string|null}
     */
    public function evaluate(Client $client, string $rule): array
    {
        $id = $client->id;

        return match ($rule) {
            'company_info' => [
                filled($client->company_name) && filled($client->website) && filled($client->industry),
                'Company name, website and industry are required.',
            ],
            'primary_contact' => [
                filled($client->primary_contact_email) || $client->contacts()->where('is_primary', true)->exists(),
                null,
            ],
            'senders_approved' => [
                SenderProfile::forClient($id)->where('approval_status', 'approved')
                    ->whereHas('authorizations', fn ($q) => $q->whereNull('revoked_at'))->exists(),
                SenderProfile::forClient($id)->count().' sender profile(s) on file.',
            ],
            'sender_photos' => (function () use ($id) {
                $missing = SenderProfile::forClient($id)->where('approval_status', 'approved')
                    ->where('photo_usage_allowed', true)->whereNull('photo_file_id')->count();

                return [$missing === 0 && SenderProfile::forClient($id)->where('approval_status', 'approved')->exists(), $missing > 0 ? "{$missing} approved sender(s) missing a picture." : null];
            })(),
            'infrastructure_info' => [
                EmailInfrastructure::forClient($id)->whereNotNull('email_provider')->exists()
                    && $client->domains()->where('type', 'primary')->exists(),
                null,
            ],
            'services_defined' => [$client->services()->exists(), $client->services()->count().' service(s).'],
            'icp_approved' => [IcpProfile::forClient($id)->where('approval_status', 'approved')->exists(), null],
            'job_titles' => [IcpJobTitle::where('client_id', $id)->whereIn('category', ['target', 'primary_decision_maker'])->exists(), null],
            'case_studies_reviewed' => (function () use ($id) {
                $pending = CaseStudy::forClient($id)->where('approval_status', 'pending')->count();

                return [$pending === 0, $pending > 0 ? "{$pending} case study(ies) awaiting review." : null];
            })(),
            'approved_claims' => [ApprovedClaim::forClient($id)->where('type', 'approved')->where('approval_status', 'approved')->exists(), null],
            'value_prop_approved' => [ValueProposition::forClient($id)->where('approval_status', 'approved')->exists(), null],
            'messaging_completed' => [MessagingProfile::forClient($id)->exists(), null],
            'reply_permissions' => [ReplyHandlingSetting::forClient($id)->whereNotNull('settings')->exists(), null],
            'critical_scenarios' => (function () use ($id) {
                $essential = ClientReplyScenario::forClient($id)->whereHas('template', fn ($q) => $q->where('is_essential', true));
                $total = (clone $essential)->count();
                $unapproved = (clone $essential)->where('approval_status', '!=', 'approved')->count();

                return [$total > 0 && $unapproved === 0, $total === 0 ? 'No essential scenarios answered yet.' : ($unapproved > 0 ? "{$unapproved} essential scenario(s) not approved." : null)];
            })(),
            'calendar_method' => [
                CalendarConnection::forClient($id)->where('is_enabled', true)
                    ->where(fn ($q) => $q->where('status', 'connected')
                        ->orWhere(fn ($m) => $m->where('provider', 'manual')->whereNotNull('booking_url')))
                    ->exists(),
                null,
            ],
            'qualification_approved' => [MeetingQualificationRule::forClient($id)->where('approval_status', 'approved')->exists(), null],
            'onboarding_approved' => [$client->onboarding_status === 'approved', null],
            'infrastructure_approved' => [$client->infrastructure_status === 'approved', null],
            default => [false, null],
        };
    }

    /**
     * @param  iterable<ClientReadinessItem>  $items
     * @return array{percent: int, total: int, complete: int, blocking_open: int, optional_open: int, departments: array<string, array{total: int, complete: int, percent: int}>}
     */
    public function summarize(iterable $items): array
    {
        $total = 0;
        $complete = 0;
        $blockingOpen = 0;
        $optionalOpen = 0;
        $departments = [];

        foreach ($items as $item) {
            if ($item->status === 'not_applicable') {
                continue;
            }
            $total++;
            $dept = $item->department ?? 'general';
            $departments[$dept] ??= ['total' => 0, 'complete' => 0, 'percent' => 0];
            $departments[$dept]['total']++;
            if ($item->status === 'complete') {
                $complete++;
                $departments[$dept]['complete']++;
            } elseif ($item->is_blocking) {
                $blockingOpen++;
            } else {
                $optionalOpen++;
            }
        }

        foreach ($departments as $key => $dept) {
            $departments[$key]['percent'] = $dept['total'] === 0 ? 100 : (int) floor($dept['complete'] / $dept['total'] * 100);
        }

        return [
            'percent' => $total === 0 ? 0 : (int) floor($complete / $total * 100),
            'total' => $total,
            'complete' => $complete,
            'blocking_open' => $blockingOpen,
            'optional_open' => $optionalOpen,
            'departments' => $departments,
        ];
    }

    public function setManualStatus(ClientReadinessItem $item, ?string $status, User $user, ?string $notes = null): ClientReadinessItem
    {
        if ($status !== null && ! in_array($status, ['complete', 'incomplete', 'not_applicable', 'blocked'], true)) {
            throw ValidationException::withMessages(['status' => 'Invalid readiness status.']);
        }

        $item->forceFill([
            'manual_status' => $status,
            'notes' => $notes ?? $item->notes,
            'updated_by' => $user->id,
        ])->save();

        $this->recalculate($item->client);

        return $item->refresh();
    }
}
