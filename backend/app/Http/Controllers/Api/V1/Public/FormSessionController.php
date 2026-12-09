<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use App\Models\ClientFormSession;
use App\Services\AccessLinkService;
use App\Services\AuditLogger;
use App\Services\FormSessionService;
use App\Services\SettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Exchanges a secure access link token for an HttpOnly session cookie, so the token never needs
 * to stay in the browser URL, history or later requests.
 */
class FormSessionController extends Controller
{
    public function __construct(
        private readonly AccessLinkService $links,
        private readonly FormSessionService $sessions,
        private readonly SettingsService $settings,
        private readonly AuditLogger $audit,
    ) {}

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['token' => ['required', 'string', 'min:32', 'max:128']]);
        $link = $this->links->findUsable($data['token']);

        if (! $link) {
            return response()->json([
                'message' => 'This link is invalid, has expired or has been replaced. Please contact your account manager for a new link.',
                'code' => 'link_invalid',
            ], 404);
        }

        $instance = $link->formInstance;
        if (! $instance || ! $instance->is_enabled) {
            return response()->json(['message' => 'This form is currently unavailable. Please contact your account manager.', 'code' => 'form_disabled'], 423);
        }

        ['session' => $session, 'secret' => $secret] = $this->sessions->start($link, $request);
        $minutes = (int) now()->diffInMinutes($session->expires_at, true);

        return response()->json(['data' => [
            'form_id' => $instance->id,
            'kind' => $instance->kind,
            'otp_required' => $session->needsOtp(),
            'otp_sent_to' => $session->otp_sent_to ? FormSessionService::maskEmail($session->otp_sent_to) : null,
            'branding' => $this->settings->branding(),
        ]])->withCookie($this->sessions->cookie($instance->kind, $secret, max(5, $minutes)));
    }

    public function verifyOtp(Request $request, string $form): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'regex:/^\d{6}$/']]);
        /** @var ClientFormSession $session */
        $session = $request->attributes->get('form_session');

        if (! $session->needsOtp()) {
            return response()->json(['data' => ['verified' => true]]);
        }
        if (! $this->sessions->verifyOtp($session, $data['code'])) {
            $this->audit->client($session, 'form.otp_failed', $session->formInstance);

            return response()->json([
                'message' => $session->refresh()->otp_attempts >= 5 ? 'Too many attempts. Request a new code.' : 'That code is incorrect or has expired.',
                'code' => 'validation_failed',
                'errors' => ['code' => ['That code is incorrect or has expired.']],
            ], 422);
        }
        $this->audit->client($session, 'form.otp_verified', $session->formInstance);

        return response()->json(['data' => ['verified' => true]]);
    }

    public function resendOtp(Request $request, string $form): JsonResponse
    {
        /** @var ClientFormSession $session */
        $session = $request->attributes->get('form_session');
        if ($session->needsOtp()) {
            $this->sessions->sendOtp($session);
        }

        return response()->json(['data' => ['sent' => true, 'otp_sent_to' => $session->otp_sent_to ? FormSessionService::maskEmail($session->otp_sent_to) : null]]);
    }

    public function destroy(Request $request, string $form): JsonResponse
    {
        /** @var ClientFormSession $session */
        $session = $request->attributes->get('form_session');
        $session->forceFill(['revoked_at' => now()])->save();
        $this->audit->client($session, 'form.signed_out', $session->formInstance);

        return response()->json(['data' => ['ok' => true]])->withCookie($this->sessions->forget($session->formInstance->kind));
    }
}
