<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class FormReminder extends BrandedNotification
{
    public function __construct(private readonly string $kind, private readonly string $url, private readonly int $progress) {}

    public function toMail(object $notifiable): MailMessage
    {
        $name = $this->kind === 'onboarding' ? 'onboarding form' : 'campaign infrastructure form';

        return $this->mail()
            ->subject("Reminder: your {$name} is {$this->progress}% complete")
            ->line("You're part way through your {$name}. Pick up exactly where you left off:")
            ->action('Continue the form', $this->url);
    }
}
