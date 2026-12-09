<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class TeamInvitationNotification extends BrandedNotification
{
    public function __construct(private readonly string $url, private readonly string $roleName, private readonly ?string $inviter) {}

    public function toMail(object $notifiable): MailMessage
    {
        return $this->mail()
            ->subject('You have been invited to Revcadence Client OS')
            ->line(($this->inviter ?? 'An administrator')." invited you to join as **{$this->roleName}**.")
            ->action('Accept invitation', $this->url)
            ->line('This invitation expires in 7 days.');
    }
}
