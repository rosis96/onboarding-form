<?php

namespace App\Services;

use App\Models\Client;
use App\Models\ClientStatusHistory;
use App\Models\User;
use Illuminate\Validation\ValidationException;

/**
 * Derives the overall client status from the independent onboarding and infrastructure
 * form statuses. Manual lifecycle statuses (ready for launch, active, paused, archived)
 * are only changed explicitly by administrators.
 */
class ClientStatusService
{
    private const MANUAL = ['ready_for_launch', 'active', 'paused', 'archived'];

    public function refresh(Client $client, string $actorType = 'system', ?string $actorId = null): Client
    {
        $client->loadMissing('formInstances');
        $onboarding = $client->formInstances->firstWhere('kind', 'onboarding');
        $infrastructure = $client->formInstances->firstWhere('kind', 'infrastructure');

        $updates = [
            'onboarding_status' => $onboarding?->status ?? 'not_started',
            'infrastructure_status' => $infrastructure?->status ?? 'not_started',
            'onboarding_progress' => $onboarding?->progress ?? 0,
            'infrastructure_progress' => $infrastructure?->progress ?? 0,
        ];

        foreach (['onboarding_status' => 'onboarding', 'infrastructure_status' => 'infrastructure'] as $column => $scope) {
            if ($client->{$column} !== $updates[$column]) {
                $this->history($client, $scope, $client->{$column}, $updates[$column], $actorType, $actorId);
            }
        }

        if (! in_array($client->status, self::MANUAL, true)) {
            $derived = $this->derive($updates['onboarding_status'], $updates['infrastructure_status']);
            if ($derived !== $client->status) {
                $this->history($client, 'overall', $client->status, $derived, $actorType, $actorId);
                $updates['status'] = $derived;
            }
        }

        $client->forceFill($updates + ['last_activity_at' => now()])->saveQuietly();

        return $client;
    }

    public function derive(string $onboarding, string $infrastructure): string
    {
        if ($onboarding === 'changes_requested' || $infrastructure === 'changes_requested') {
            return 'changes_requested';
        }
        if ($onboarding === 'approved' && $infrastructure === 'approved') {
            return 'approved';
        }
        if ($infrastructure === 'submitted' || ($infrastructure === 'approved' && $onboarding === 'submitted')) {
            return in_array($onboarding, ['submitted', 'approved'], true) ? 'awaiting_review' : 'infrastructure_submitted';
        }
        if ($infrastructure === 'in_progress' || $infrastructure === 'approved') {
            return 'infrastructure_in_progress';
        }
        if ($onboarding === 'submitted' || $onboarding === 'approved') {
            return 'onboarding_submitted';
        }
        if ($onboarding === 'in_progress') {
            return 'onboarding_in_progress';
        }

        return 'not_started';
    }

    /**
     * Explicitly set a lifecycle status. "Ready for launch" requires every blocking readiness item.
     */
    public function setManual(Client $client, string $status, User $user, ?string $note = null): Client
    {
        if (! in_array($status, Client::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Unknown status.']);
        }

        if ($status === 'ready_for_launch') {
            $blocking = $client->readinessItems()->where('is_blocking', true)->whereNotIn('status', ['complete', 'not_applicable'])->pluck('label');
            if ($blocking->isNotEmpty()) {
                throw ValidationException::withMessages([
                    'status' => 'Resolve all blocking readiness items first: '.$blocking->implode(', '),
                ]);
            }
        }

        $previous = $client->status;
        $client->forceFill([
            'status' => $status,
            'archived_at' => $status === 'archived' ? now() : $client->archived_at,
        ])->save();
        $this->history($client, 'overall', $previous, $status, 'user', $user->id, $note);

        if (! in_array($status, self::MANUAL, true)) {
            // Returning to an automatic status: recompute from the form statuses.
            $client->forceFill(['status' => $this->derive($client->onboarding_status, $client->infrastructure_status)])->save();
        }

        return $client;
    }

    private function history(Client $client, string $scope, ?string $from, string $to, string $actorType, ?string $actorId, ?string $note = null): void
    {
        ClientStatusHistory::create([
            'client_id' => $client->id,
            'scope' => $scope,
            'from_status' => $from,
            'to_status' => $to,
            'changed_by_type' => $actorType,
            'changed_by_id' => $actorId,
            'note' => $note,
            'created_at' => now(),
        ]);
    }
}
