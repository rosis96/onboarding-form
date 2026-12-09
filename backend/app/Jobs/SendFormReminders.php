<?php

namespace App\Jobs;

use App\Models\ClientFormInstance;
use App\Notifications\FormReminder;
use App\Services\AccessLinkService;
use App\Services\AuditLogger;
use App\Services\NotificationDispatcher;
use App\Services\SettingsService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Sends reminders for unfinished client forms. Submitted, approved, disabled, paused or archived
 * forms never receive reminders, so reminders stop automatically once a form is submitted.
 */
class SendFormReminders implements ShouldQueue
{
    use Queueable;

    public function handle(SettingsService $settings, NotificationDispatcher $dispatcher, AccessLinkService $links, AuditLogger $audit): void
    {
        if (! $settings->get('reminders.enabled', true)) {
            return;
        }
        $first = max(1, (int) $settings->get('reminders.first_after_days', 3));
        $frequency = max(1, (int) $settings->get('reminders.frequency_days', 4));
        $max = (int) $settings->get('reminders.max_count', 3);
        if ($max <= 0) {
            return;
        }

        ClientFormInstance::query()
            ->whereIn('status', ['not_started', 'in_progress'])
            ->where('is_enabled', true)
            ->where('reminders_sent', '<', $max)
            ->where('created_at', '<=', now()->subDays($first))
            ->where(fn ($q) => $q->whereNull('last_reminder_at')->orWhere('last_reminder_at', '<=', now()->subDays($frequency)))
            ->whereHas('client', fn ($q) => $q->whereNotIn('status', ['paused', 'archived'])->whereNotNull('primary_contact_email'))
            ->with('client')
            ->chunkById(100, function ($instances) use ($dispatcher, $links, $audit) {
                foreach ($instances as $instance) {
                    $client = $instance->client;
                    if ($client->setting('reminders_disabled', false)) {
                        continue;
                    }
                    // Infrastructure reminders wait until the infrastructure link has been shared.
                    $link = $instance->accessLinks()->where('status', 'active')->whereNotNull('last_sent_at')->latest()->first();
                    if (! $link || ! $link->isUsable()) {
                        continue;
                    }
                    $number = $instance->reminders_sent + 1;
                    $sent = $dispatcher->toEmail(
                        $client->primary_contact_email,
                        new FormReminder($instance->kind, $links->url($instance->kind, (string) $link->token_encrypted), (int) $instance->progress),
                        "reminder:{$instance->id}:{$number}",
                        $client,
                    );
                    if ($sent) {
                        $instance->forceFill(['reminders_sent' => $number, 'last_reminder_at' => now()])->save();
                        $audit->system('form.reminder_sent', $instance, ['kind' => $instance->kind, 'number' => $number], $client->id);
                    }
                }
            });
    }
}
