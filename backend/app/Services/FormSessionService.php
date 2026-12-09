<?php

namespace App\Services;

use App\Models\ClientAccessLink;
use App\Models\ClientFormSession;
use App\Notifications\FormAccessCode;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Exchanges a secure access link for a narrowly scoped form session.
 *
 * The session secret lives only in an HttpOnly, SameSite=Strict cookie named per form kind,
 * so a client with the onboarding link cannot use it for the infrastructure form (or the
 * admin API). Revoking or disabling a link revokes every session created from it.
 */
class FormSessionService
{
    public const COOKIES = ['onboarding' => 'rc_fs_onboarding', 'infrastructure' => 'rc_fs_infrastructure'];

    public function __construct(private readonly AuditLogger $audit, private readonly SettingsService $settings) {}

    /**
     * @return array{session: ClientFormSession, secret: string}
     */
    public function start(ClientAccessLink $link, Request $request): array
    {
        $secret = rtrim(strtr(base64_encode(random_bytes(40)), '+/', '-_'), '=');
        $hours = max(1, (int) $this->settings->get('security.form_session_hours', 12));

        $session = new ClientFormSession([
            'client_form_instance_id' => $link->client_form_instance_id,
            'client_access_link_id' => $link->id,
            'ip_address' => $request->ip(),
            'user_agent' => substr((string) $request->userAgent(), 0, 500),
            'expires_at' => now()->addHours($hours),
            'last_seen_at' => now(),
        ]);
        $session->client_id = $link->client_id;
        $session->session_hash = hash('sha256', $secret);
        $session->save();

        $link->forceFill(['last_accessed_at' => now(), 'access_count' => $link->access_count + 1])->save();

        if ($link->require_otp) {
            $this->sendOtp($session);
        }

        $this->audit->client($session, 'form.accessed', $link->formInstance, ['kind' => $link->kind]);

        return ['session' => $session, 'secret' => $secret];
    }

    public function resolve(Request $request, string $instanceId): ?ClientFormSession
    {
        foreach (self::COOKIES as $cookie) {
            $secret = $request->cookie($cookie);
            if (! is_string($secret) || strlen($secret) < 32) {
                continue;
            }

            $session = ClientFormSession::where('session_hash', hash('sha256', $secret))
                ->where('client_form_instance_id', $instanceId)
                ->with('accessLink', 'formInstance')
                ->first();

            if ($session && $this->isValid($session)) {
                if ($session->last_seen_at === null || $session->last_seen_at->lt(now()->subMinute())) {
                    $hours = max(1, (int) $this->settings->get('security.form_session_hours', 12));
                    $session->forceFill(['last_seen_at' => now(), 'expires_at' => now()->addHours($hours)])->save();
                }

                return $session;
            }
        }

        return null;
    }

    public function isValid(ClientFormSession $session): bool
    {
        return $session->revoked_at === null
            && $session->expires_at->isFuture()
            && $session->accessLink !== null
            && $session->accessLink->isUsable();
    }

    public function cookie(string $kind, string $secret, int $minutes): Cookie
    {
        return cookie(
            self::COOKIES[$kind],
            $secret,
            $minutes,
            '/',
            null,
            (bool) config('session.secure', false),
            true,
            false,
            'strict',
        );
    }

    public function forget(string $kind): Cookie
    {
        return cookie()->forget(self::COOKIES[$kind]);
    }

    public function sendOtp(ClientFormSession $session): void
    {
        $client = $session->client;
        $email = $client->primary_contact_email;
        if (! $email) {
            return;
        }

        $code = (string) random_int(100000, 999999);
        $session->forceFill([
            'otp_code_hash' => hash('sha256', $code.$session->id),
            'otp_sent_to' => $email,
            'otp_expires_at' => now()->addMinutes(15),
            'otp_attempts' => 0,
            'otp_verified_at' => null,
        ])->save();

        Notification::route('mail', $email)->notify(new FormAccessCode($code, $client->company_name));
    }

    public function verifyOtp(ClientFormSession $session, string $code): bool
    {
        if ($session->otp_attempts >= 5 || $session->otp_expires_at === null || $session->otp_expires_at->isPast()) {
            return false;
        }

        $session->increment('otp_attempts');
        if (! hash_equals((string) $session->otp_code_hash, hash('sha256', $code.$session->id))) {
            return false;
        }

        $session->forceFill(['otp_verified_at' => now()])->save();
        $this->audit->client($session, 'form.otp_verified');

        return true;
    }

    public static function maskEmail(?string $email): ?string
    {
        if (! $email || ! str_contains($email, '@')) {
            return null;
        }
        [$local, $domain] = explode('@', $email, 2);

        return substr($local, 0, 1).str_repeat('•', max(2, strlen($local) - 1)).'@'.$domain;
    }
}
