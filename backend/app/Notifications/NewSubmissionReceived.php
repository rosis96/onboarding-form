<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class NewSubmissionReceived extends BrandedNotification
{
    public function __construct(
        private readonly string $clientId,
        private readonly string $companyName,
        private readonly string $kind,
        private readonly int $revision,
        private readonly bool $isClarification,
    ) {}

    public function via(object $notifiable): array
    {
        return ['mail', 'database'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $what = $this->isClarification ? 'clarification response' : "{$this->kind} submission";

        return $this->mail()
            ->subject("{$this->companyName}: new {$what}")
            ->line("{$this->companyName} submitted their {$what} (revision {$this->revision}).")
            ->action('Review submission', $this->adminUrl("clients/{$this->clientId}/{$this->kind}"));
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'title' => $this->isClarification ? 'Clarification response received' : 'New submission',
            'body' => "{$this->companyName} submitted the {$this->kind} form (revision {$this->revision}).",
            'client_id' => $this->clientId,
            'url' => "/admin/clients/{$this->clientId}/{$this->kind}",
        ];
    }
}
