<?php

namespace Database\Seeders\Data;

/**
 * Default reply-handling and meeting "what if" scenarios.
 *
 * Handling methods: respond_independently, guide_to_meeting, share_information, share_document,
 * ask_qualifying_questions, schedule_follow_up, forward_to_client, request_approval,
 * close_conversation, apply_suppression, custom.
 */
final class ReplyScenarios
{
    /**
     * @return array<int, array{key: string, title: string, example_message: string, default_handling_method: string, is_essential: bool, enforces_suppression?: bool, guidance?: string}>
     */
    public static function reply(): array
    {
        $s = fn (string $key, string $title, string $example, string $method, bool $essential = false, array $extra = []) => array_merge([
            'key' => $key, 'title' => $title, 'example_message' => $example, 'default_handling_method' => $method, 'is_essential' => $essential,
        ], $extra);

        return [
            $s('interested', 'What if a prospect expresses interest?', 'This sounds interesting, tell me more.', 'guide_to_meeting', true),
            $s('more_information', 'What if a prospect asks for more information?', 'Can you send over some more details?', 'share_information', true),
            $s('pricing', 'What if a prospect asks about pricing?', 'How much does this cost?', 'request_approval', true),
            $s('price_range', 'What if a prospect asks for a price range?', 'Can you give me a ballpark range?', 'request_approval'),
            $s('proposal', 'What if a prospect asks for a proposal?', 'Could you put together a proposal for us?', 'guide_to_meeting'),
            $s('quotation', 'What if a prospect asks for a quotation?', 'Can you send a quote?', 'forward_to_client'),
            $s('phone_call', 'What if a prospect asks for a phone call?', 'Can you just give me a call?', 'guide_to_meeting', true),
            $s('demo', 'What if a prospect asks for a product demo?', 'Do you have a demo I could see?', 'guide_to_meeting'),
            $s('free_consultation', 'What if a prospect asks for a free consultation?', 'Do you offer a free consultation?', 'guide_to_meeting'),
            $s('free_trial', 'What if a prospect asks for a free trial?', 'Is there a free trial?', 'request_approval'),
            $s('discount', 'What if a prospect asks for a discount?', 'Can you do any better on price?', 'request_approval'),
            $s('case_study', 'What if a prospect asks for a case study?', 'Do you have any examples of work like this?', 'share_document', true),
            $s('references', 'What if a prospect asks for customer references?', 'Can I speak to one of your customers?', 'forward_to_client'),
            $s('previous_experience', 'What if a prospect asks about previous experience?', 'Have you worked with companies like ours before?', 'share_information'),
            $s('competitors', 'What if a prospect asks about competitors?', 'How are you different from [competitor]?', 'share_information'),
            $s('differentiation', 'What if a prospect asks what makes the company different?', 'Why should we choose you?', 'share_information', true),
            $s('guarantees', 'What if a prospect asks about guarantees?', 'Do you guarantee results?', 'request_approval'),
            $s('existing_provider', 'What if a prospect already works with another provider?', 'We already work with someone for this.', 'ask_qualifying_questions', true),
            $s('no_budget', 'What if a prospect does not have the budget?', "We don't have budget for this right now.", 'schedule_follow_up', true),
            $s('not_ready', 'What if a prospect is interested but not currently ready?', 'Interesting, but the timing is not right.', 'schedule_follow_up', true),
            $s('reconnect_later', 'What if a prospect asks us to reconnect later?', 'Reach out again next quarter.', 'schedule_follow_up'),
            $s('wrong_person', 'What if a prospect is not the right decision-maker?', "I'm not the right person for this.", 'ask_qualifying_questions', true),
            $s('referral', 'What if a prospect refers us to another person?', 'You should speak with our COO, Jane.', 'respond_independently'),
            $s('technical_question', 'What if a prospect asks a technical question?', 'Does this integrate with our existing systems?', 'forward_to_client'),
            $s('nda', 'What if a prospect requests an NDA?', 'We would need an NDA before sharing details.', 'forward_to_client'),
            $s('commission', 'What if a prospect requests a commission-based arrangement?', 'Would you work on commission only?', 'forward_to_client'),
            $s('partnership', 'What if a prospect wants a partnership?', 'We might be interested in partnering instead.', 'forward_to_client'),
            $s('other_service', 'What if a prospect is interested in another service?', 'Do you also do [other service]?', 'guide_to_meeting'),
            $s('in_person', 'What if a prospect wants an in-person meeting?', 'Can we meet in person?', 'request_approval'),
            $s('data_source', 'What if a prospect asks how we obtained their information?', 'How did you get my email address?', 'respond_independently', true, [
                'guidance' => 'Answer transparently and factually about the public business sources used, and offer to remove them from future outreach.',
            ]),
            $s('removal_request', 'What if a prospect requests removal from future outreach?', 'Please remove me from your list.', 'apply_suppression', true, [
                'enforces_suppression' => true,
                'guidance' => 'Always honored: the contact is suppressed immediately regardless of any other client preference.',
            ]),
            $s('negative_response', 'What if a prospect sends a negative or angry response?', 'Stop spamming me.', 'close_conversation', true, [
                'guidance' => 'Apologize briefly, do not argue, and apply suppression if the prospect asks not to be contacted.',
            ]),
            $s('speak_to_ceo', 'What if a prospect asks to speak directly with the CEO?', 'I only want to talk to your CEO.', 'request_approval'),
            $s('phone_number', 'What if a prospect provides their phone number?', 'Call me on +1 555 0100.', 'forward_to_client'),
            $s('stopped_responding', 'What if a prospect stops responding after expressing interest?', '(No reply after showing interest)', 'schedule_follow_up'),
            $s('other_channel', 'What if a prospect asks to communicate through another channel?', 'Message me on LinkedIn instead.', 'respond_independently'),
            $s('info_not_on_website', 'What if a prospect asks for information not available on the website?', "I couldn't find this on your site, can you explain?", 'share_information'),
            $s('delivery_timeline', 'What if a prospect asks about delivery timelines?', 'How long would this take?', 'share_information'),
            $s('payment_terms', 'What if a prospect asks about payment terms?', 'What are your payment terms?', 'forward_to_client'),
            $s('custom_service', 'What if a prospect asks for a customized service?', 'Could you tailor this to our needs?', 'guide_to_meeting'),
        ];
    }

    /**
     * @return array<int, array{key: string, title: string, example_message: string, default_handling_method: string, is_essential: bool}>
     */
    public static function meeting(): array
    {
        $s = fn (string $key, string $title, string $method, bool $essential = false) => [
            'key' => "meeting_{$key}", 'title' => $title, 'example_message' => '', 'default_handling_method' => $method, 'is_essential' => $essential,
        ];

        return [
            $s('calendar_full', 'What if the primary calendar is fully booked?', 'custom', true),
            $s('alternative_time', 'What if a prospect requests an alternative time?', 'respond_independently', true),
            $s('same_day', 'What if a prospect requests a same-day meeting?', 'request_approval'),
            $s('phone_call', 'What if a prospect requests a phone call?', 'respond_independently'),
            $s('cancels', 'What if a prospect cancels?', 'schedule_follow_up', true),
            $s('reschedule', 'What if a prospect requests rescheduling?', 'respond_independently', true),
            $s('prospect_no_show', 'What if a prospect does not attend?', 'schedule_follow_up', true),
            $s('host_no_show', "What if the client's meeting host does not attend?", 'forward_to_client', true),
            $s('specific_executive', 'What if a prospect requests a specific executive?', 'request_approval'),
            $s('additional_decision_makers', 'What if additional decision-makers want to attend?', 'respond_independently'),
            $s('outside_icp', 'What if a prospect is outside the agreed ICP?', 'request_approval', true),
            $s('outside_hours', 'What if a prospect requests a meeting outside business hours?', 'request_approval'),
            $s('in_person', 'What if a prospect requests an in-person meeting?', 'request_approval'),
            $s('multiple_hosts', 'What if multiple hosts are available?', 'custom'),
            $s('integration_down', 'What if the calendar integration stops working?', 'custom', true),
        ];
    }
}
