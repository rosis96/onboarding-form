<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class SubmissionApproved extends BrandedNotification
{
    public function __construct(private readonly string $kind, private readonly ?string $nextUrl = null) {}

    public function toMail(object $notifiable): MailMessage
    {
        $mail = $this->mail()
            ->subject($this->kind === 'onboarding' ? 'Your onboarding is approved' : 'Your campaign information is approved')
            ->line('Our team has reviewed and approved your submission. Thank you!');

        if ($this->nextUrl) {
            $mail->line('Next, please complete the campaign infrastructure form.')->action('Continue', $this->nextUrl);
        }

        return $mail;
    }
}
