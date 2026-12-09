<?php

namespace App\Listeners;

use App\Events\FormSubmitted;
use App\Notifications\NewSubmissionReceived;
use App\Notifications\SubmissionConfirmation;
use App\Services\NotificationDispatcher;

class SendSubmissionNotifications
{
    public function __construct(private readonly NotificationDispatcher $dispatcher) {}

    public function handle(FormSubmitted $event): void
    {
        $instance = $event->instance;
        $client = $instance->client;
        $revision = $event->revision;

        foreach ($this->dispatcher->clientRecipients($client) as $user) {
            $this->dispatcher->toUser(
                $user,
                new NewSubmissionReceived($client->id, $client->company_name, $instance->kind, $revision->revision_number, $event->isClarificationResponse),
                "submission:{$revision->id}",
                $client,
            );
        }

        if ($client->primary_contact_email && ! $event->isClarificationResponse) {
            $this->dispatcher->toEmail(
                $client->primary_contact_email,
                new SubmissionConfirmation($instance->kind, $client->company_name),
                "submission-confirmation:{$revision->id}",
                $client,
            );
        }
    }
}
