<?php

namespace App\Notifications;

use App\Services\SettingsService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Base class for queued, branded notifications. Sender name and reply-to come from settings.
 */
abstract class BrandedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    /** @var array<int, int> */
    public array $backoff = [30, 120, 600];

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    protected function mail(): MailMessage
    {
        $settings = app(SettingsService::class);
        $message = (new MailMessage)->from(
            (string) config('mail.from.address'),
            (string) ($settings->get('notifications.sender_name') ?: $settings->get('branding.company_name', 'Revcadence')),
        );

        $replyTo = $settings->get('notifications.reply_to');
        if (is_string($replyTo) && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $message->replyTo($replyTo);
        }

        return $message->salutation('— The '.$settings->get('branding.company_name', 'Revcadence').' team');
    }

    protected function adminUrl(string $path): string
    {
        return rtrim((string) config('app.frontend_url'), '/').'/admin/'.ltrim($path, '/');
    }
}
