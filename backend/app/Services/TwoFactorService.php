<?php

namespace App\Services;

use App\Models\User;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;

/**
 * TOTP two-factor authentication. Secrets and recovery codes are encrypted at rest.
 */
class TwoFactorService
{
    public function __construct(private readonly Google2FA $google2fa = new Google2FA) {}

    /**
     * @return array{secret: string, otpauth_url: string, qr_svg: string}
     */
    public function begin(User $user): array
    {
        $secret = $this->google2fa->generateSecretKey(32);
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => null])->save();

        $url = $this->google2fa->getQRCodeUrl(config('app.name'), $user->email, $secret);
        $writer = new Writer(new ImageRenderer(new RendererStyle(192, 1), new SvgImageBackEnd));

        return ['secret' => $secret, 'otpauth_url' => $url, 'qr_svg' => $writer->writeString($url)];
    }

    /**
     * @return array<int, string>|null Recovery codes when confirmed.
     */
    public function confirm(User $user, string $code): ?array
    {
        if (! $user->two_factor_secret || ! $this->verify($user, $code)) {
            return null;
        }

        $codes = $this->generateRecoveryCodes();
        $user->forceFill(['two_factor_confirmed_at' => now(), 'two_factor_recovery_codes' => $codes])->save();

        return $codes;
    }

    public function verify(User $user, string $code): bool
    {
        $code = preg_replace('/\s+/', '', $code) ?? '';
        if (! $user->two_factor_secret || ! preg_match('/^\d{6}$/', $code)) {
            return false;
        }

        // Prevent replay of the same code inside its validity window.
        $replayKey = "2fa-used:{$user->id}:{$code}";
        if (Cache::has($replayKey)) {
            return false;
        }

        $valid = (bool) $this->google2fa->verifyKey((string) $user->two_factor_secret, $code, 1);
        if ($valid) {
            Cache::put($replayKey, true, 120);
        }

        return $valid;
    }

    public function useRecoveryCode(User $user, string $code): bool
    {
        $codes = $user->two_factor_recovery_codes ?? [];
        $normalized = strtoupper(trim($code));
        foreach ($codes as $index => $stored) {
            if (hash_equals($stored, $normalized)) {
                unset($codes[$index]);
                $user->forceFill(['two_factor_recovery_codes' => array_values($codes)])->save();

                return true;
            }
        }

        return false;
    }

    public function disable(User $user): void
    {
        $user->forceFill(['two_factor_secret' => null, 'two_factor_recovery_codes' => null, 'two_factor_confirmed_at' => null])->save();
    }

    /**
     * @return array<int, string>
     */
    public function generateRecoveryCodes(): array
    {
        return collect(range(1, 8))->map(fn () => strtoupper(Str::random(5).'-'.Str::random(5)))->all();
    }
}
