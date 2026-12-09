<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\ClientFormSession;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Request;

/**
 * Writes sanitized audit records. Secrets, tokens and credentials are always redacted.
 */
class AuditLogger
{
    private const REDACTED_KEYS = [
        'password', 'password_confirmation', 'token', 'token_hash', 'token_encrypted', 'access_token', 'refresh_token',
        'credentials', 'secret', 'secrets', 'api_key', 'personal_access_token', 'two_factor_secret', 'code',
        'recovery_codes', 'session', 'otp', 'client_secret', 'authorization',
    ];

    /**
     * @param  array<string, mixed>  $metadata
     */
    public function user(?User $user, string $action, Model|string|null $resource = null, array $metadata = [], ?string $clientId = null): AuditLog
    {
        return $this->write($user ? 'user' : 'system', $user?->id, $user?->name ?? 'System', $action, $resource, $metadata, $clientId);
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    public function client(ClientFormSession $session, string $action, Model|string|null $resource = null, array $metadata = []): AuditLog
    {
        return $this->write('client', $session->id, 'Client form session', $action, $resource, $metadata, $session->client_id);
    }

    /**
     * Log on behalf of an actor descriptor: ['type' => user|client|system, 'id' => ..., 'label' => ...].
     *
     * @param  array{type: string, id: string|null, label?: string|null}  $actor
     * @param  array<string, mixed>  $metadata
     */
    public function actor(array $actor, string $action, Model|string|null $resource = null, array $metadata = [], ?string $clientId = null): AuditLog
    {
        return $this->write($actor['type'], $actor['id'] ?? null, $actor['label'] ?? null, $action, $resource, $metadata, $clientId);
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    public function system(string $action, Model|string|null $resource = null, array $metadata = [], ?string $clientId = null): AuditLog
    {
        return $this->write('system', null, 'System', $action, $resource, $metadata, $clientId);
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function write(string $actorType, ?string $actorId, ?string $actorLabel, string $action, Model|string|null $resource, array $metadata, ?string $clientId): AuditLog
    {
        $resourceType = null;
        $resourceId = null;
        if ($resource instanceof Model) {
            $resourceType = class_basename($resource);
            $resourceId = (string) $resource->getKey();
            $clientId ??= $resource->getAttribute('client_id') ?? ($resourceType === 'Client' ? $resourceId : null);
        } elseif (is_string($resource)) {
            $resourceType = $resource;
        }

        return AuditLog::create([
            'actor_type' => $actorType,
            'actor_id' => $actorId,
            'actor_label' => $actorLabel,
            'action' => $action,
            'resource_type' => $resourceType,
            'resource_id' => $resourceId !== null ? substr($resourceId, 0, 26) : null,
            'client_id' => $clientId,
            'ip_address' => Request::ip(),
            'user_agent' => substr((string) Request::userAgent(), 0, 500),
            'metadata' => $this->sanitize($metadata),
            'created_at' => now(),
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function sanitize(array $data, int $depth = 0): array
    {
        $clean = [];
        foreach ($data as $key => $value) {
            if (is_string($key) && $this->isSensitiveKey($key)) {
                $clean[$key] = '[redacted]';

                continue;
            }
            if (is_array($value)) {
                $clean[$key] = $depth > 3 ? '[truncated]' : $this->sanitize($value, $depth + 1);

                continue;
            }
            $clean[$key] = is_string($value) && mb_strlen($value) > 500 ? mb_substr($value, 0, 500).'…' : $value;
        }

        return $clean;
    }

    private function isSensitiveKey(string $key): bool
    {
        $lower = strtolower($key);
        foreach (self::REDACTED_KEYS as $needle) {
            if ($lower === $needle || str_contains($lower, 'password') || str_contains($lower, 'secret') || str_ends_with($lower, '_token')) {
                return true;
            }
        }

        return false;
    }
}
