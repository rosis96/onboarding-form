<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class FormAccessCode extends BrandedNotification
{
    public function __construct(private readonly string $code, private readonly string $companyName) {}

    public function toMail(object $notifiable): MailMessage
    {
        return $this->mail()
            ->subject('Your verification code')
            ->line("Use this code to continue the {$this->companyName} form:")
            ->line("**{$this->code}**")
            ->line('The code expires in 15 minutes. If you did not request it, you can ignore this email.');
    }
}
