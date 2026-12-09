<?php

namespace App\Services;

use App\Models\Client;
use App\Models\NotificationDispatch;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Notification as NotificationFacade;

/**
 * Sends notifications at most once per dedupe key (prevents duplicate emails on retries,
 * double submissions or overlapping scheduler runs).
 */
class NotificationDispatcher
{
    public function toEmail(string $email, Notification $notification, string $dedupeKey, ?Client $client = null): bool
    {
        if (! $this->claim($dedupeKey, $notification, $email, $client)) {
            return false;
        }

        NotificationFacade::route('mail', $email)->notify($notification);

        return true;
    }

    public function toUser(User $user, Notification $notification, string $dedupeKey, ?Client $client = null): bool
    {
        if (! $user->is_active || ! $this->claim($dedupeKey.'|'.$user->id, $notification, $user->email, $client)) {
            return false;
        }

        $user->notify($notification);

        return true;
    }

    private function claim(string $key, Notification $notification, string $recipient, ?Client $client): bool
    {
        try {
            NotificationDispatch::create([
                'dedupe_key' => substr(hash('sha256', $key), 0, 64),
                'notification_type' => class_basename($notification),
                'recipient' => substr($recipient, 0, 191),
                'client_id' => $client?->id,
                'created_at' => now(),
            ]);

            return true;
        } catch (UniqueConstraintViolationException) {
            return false;
        }
    }

    /**
     * Internal recipients for a client event: account manager, assigned team and configured admins.
     *
     * @return Collection<int, User>
     */
    public function clientRecipients(Client $client): Collection
    {
        $ids = $client->assignments()->pluck('user_id')->push($client->account_manager_id)->filter()->unique();
        $configured = (array) app(SettingsService::class)->get('notifications.admin_recipients', []);

        return User::where('is_active', true)
            ->where(fn ($q) => $q->whereIn('id', $ids)->orWhereIn('email', $configured))
            ->get();
    }
}
