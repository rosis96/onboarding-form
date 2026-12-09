<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class SubmissionConfirmation extends BrandedNotification
{
    public function __construct(private readonly string $kind, private readonly string $companyName) {}

    public function toMail(object $notifiable): MailMessage
    {
        $name = $this->kind === 'onboarding' ? 'onboarding form' : 'campaign infrastructure form';

        return $this->mail()
            ->subject("We received your {$name}")
            ->line("Thank you — we've received the {$name} for {$this->companyName}.")
            ->line('Our team will review it and reach out if anything needs clarification.');
    }
}
