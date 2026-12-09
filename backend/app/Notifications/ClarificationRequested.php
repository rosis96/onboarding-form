<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

class ClarificationRequested extends BrandedNotification
{
    /**
     * @param  array<int, array{label: string|null, message: string}>  $items
     */
    public function __construct(private readonly array $items, private readonly ?string $url) {}

    public function toMail(object $notifiable): MailMessage
    {
        $mail = $this->mail()
            ->subject('A few questions need clarification')
            ->line('Thanks for your submission. Our team needs a little more detail on the following:');

        foreach ($this->items as $item) {
            $mail->line('• '.($item['label'] ? "**{$item['label']}** — " : '').$item['message']);
        }

        if ($this->url) {
            $mail->action('Update your answers', $this->url);
        }

        return $mail->line('Only the highlighted questions need updating.');
    }
}
