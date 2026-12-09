<?php

namespace App\Notifications;

use App\Models\NotificationPreference;
use Illuminate\Notifications\Messages\MailMessage;

/**
 * Generic internal alert (calendar connection failures, completed exports, ...).
 */
class AdminAlert extends BrandedNotification
{
    public function __construct(
        private readonly string $type,
        private readonly string $title,
        private readonly string $body,
        private readonly ?string $path = null,
        private readonly ?string $clientId = null,
    ) {}

    public function via(object $notifiable): array
    {
        $preference = method_exists($notifiable, 'getKey')
            ? NotificationPreference::where('user_id', $notifiable->getKey())->where('notification_type', $this->type)->first()
            : null;

        $channels = [];
        if (! $preference || $preference->mail) {
            $channels[] = 'mail';
        }
        if (! $preference || $preference->database) {
            $channels[] = 'database';
        }

        return $channels;
    }

    public function toMail(object $notifiable): MailMessage
    {
        $mail = $this->mail()->subject($this->title)->line($this->body);

        return $this->path ? $mail->action('Open', $this->adminUrl($this->path)) : $mail;
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'type' => $this->type,
            'title' => $this->title,
            'body' => $this->body,
            'client_id' => $this->clientId,
            'url' => $this->path ? '/admin/'.ltrim($this->path, '/') : null,
        ];
    }
}
