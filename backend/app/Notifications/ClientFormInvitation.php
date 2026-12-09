<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class ClientFormInvitation extends BrandedNotification
{
    public function __construct(
        private readonly string $kind,
        private readonly string $url,
        private readonly string $companyName,
        private readonly ?string $contactName = null,
        private readonly ?string $personalMessage = null,
    ) {}

    public function toMail(object $notifiable): MailMessage
    {
        $isOnboarding = $this->kind === 'onboarding';
        $mail = $this->mail()
            ->subject($isOnboarding ? "Welcome — let's get {$this->companyName} onboarded" : 'Your campaign infrastructure form is ready')
            ->greeting($this->contactName ? "Hi {$this->contactName}," : 'Hello,')
            ->line($isOnboarding
                ? 'Please complete a short onboarding form so we can set up your account and sender infrastructure.'
                : 'Please complete the campaign infrastructure form so we can prepare targeting, messaging and booking.');

        if ($this->personalMessage) {
            $mail->line($this->personalMessage);
        }

        return $mail
            ->action($isOnboarding ? 'Start onboarding' : 'Open the form', $this->url)
            ->line('Your progress is saved automatically, so you can leave and come back at any time.')
            ->line('This link is unique to your company. Please do not forward it.');
    }
}
