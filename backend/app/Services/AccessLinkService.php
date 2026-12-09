<?php

namespace App\Services;

use App\Models\ClientAccessLink;
use App\Models\ClientFormInstance;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Secure, independent client form links.
 *
 * Tokens are 48 random bytes (base64url). Lookups use a SHA-256 hash. An encrypted copy is kept
 * so authorized staff can copy the link again; revealing it is audit-logged.
 */
class AccessLinkService
{
    public function __construct(private readonly AuditLogger $audit) {}

    public static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    public function url(string $kind, string $token): string
    {
        return rtrim((string) config('app.frontend_url'), '/')."/{$kind}/{$token}";
    }

    /**
     * @return array{link: ClientAccessLink, token: string, url: string}
     */
    public function create(ClientFormInstance $instance, ?User $user, CarbonInterface|string|null $expiresAt = null, bool $requireOtp = false): array
    {
        $token = $this->generateToken();
        $expires = $expiresAt === null ? $this->defaultExpiry() : Carbon::parse($expiresAt);

        $link = new ClientAccessLink([
            'client_form_instance_id' => $instance->id,
            'kind' => $instance->kind,
            'token_hint' => substr($token, -6),
            'status' => 'active',
            'require_otp' => $requireOtp,
            'expires_at' => $expires,
            'created_by' => $user?->id,
        ]);
        $link->client_id = $instance->client_id;
        $link->token_hash = self::hash($token);
        $link->token_encrypted = $token;
        $link->save();

        $this->audit->user($user, 'access_link.created', $link, ['kind' => $instance->kind, 'expires_at' => $expires?->toIso8601String()]);

        return ['link' => $link, 'token' => $token, 'url' => $this->url($instance->kind, $token)];
    }

    /**
     * Revoke the current link and issue a new one. All sessions of the old link end immediately.
     *
     * @return array{link: ClientAccessLink, token: string, url: string}
     */
    public function regenerate(ClientAccessLink $link, User $user): array
    {
        return DB::transaction(function () use ($link, $user) {
            $this->revoke($link, $user, 'regenerated');

            return $this->create($link->formInstance, $user, $link->expires_at?->isFuture() ? $link->expires_at : null, $link->require_otp);
        });
    }

    public function revoke(ClientAccessLink $link, ?User $user, string $reason = 'revoked'): void
    {
        DB::transaction(function () use ($link, $user) {
            $link->forceFill(['status' => 'revoked', 'revoked_at' => now(), 'revoked_by' => $user?->id])->save();
            $link->sessions()->whereNull('revoked_at')->update(['revoked_at' => now()]);
        });

        $this->audit->user($user, 'access_link.revoked', $link, ['reason' => $reason]);
    }

    public function setEnabled(ClientAccessLink $link, bool $enabled, User $user): void
    {
        if ($link->status === 'revoked') {
            return;
        }

        $link->forceFill(['status' => $enabled ? 'active' : 'disabled'])->save();
        if (! $enabled) {
            $link->sessions()->whereNull('revoked_at')->update(['revoked_at' => now()]);
        }

        $this->audit->user($user, $enabled ? 'access_link.enabled' : 'access_link.disabled', $link);
    }

    public function reveal(ClientAccessLink $link, User $user): string
    {
        $this->audit->user($user, 'access_link.revealed', $link);

        return $this->url($link->kind, (string) $link->token_encrypted);
    }

    public function findUsable(string $token): ?ClientAccessLink
    {
        if (strlen($token) < 32 || strlen($token) > 128) {
            return null;
        }

        $link = ClientAccessLink::where('token_hash', self::hash($token))->first();

        return $link && $link->isUsable() ? $link : null;
    }

    private function generateToken(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(48)), '+/', '-_'), '=');
    }

    private function defaultExpiry(): ?Carbon
    {
        $days = (int) app(SettingsService::class)->get('security.link_expiration_days', 0);

        return $days > 0 ? now()->addDays($days) : null;
    }
}
