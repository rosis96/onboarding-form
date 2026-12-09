<?php

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin User
 */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $withPermissions = $request->user()?->is($this->resource) || $request->user()?->hasPermission('team.manage');

        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'job_title' => $this->job_title,
            'department' => $this->department,
            'timezone' => $this->timezone,
            'is_active' => $this->is_active,
            'two_factor_enabled' => $this->hasTwoFactorEnabled(),
            'last_login_at' => $this->last_login_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'roles' => $this->whenLoaded('roles', fn () => $this->roles->map(fn ($r) => ['id' => $r->id, 'key' => $r->key, 'name' => $r->name])),
            'direct_permissions' => $this->when($withPermissions && $this->relationLoaded('directPermissions'), fn () => $this->directPermissions->map(fn ($p) => ['key' => $p->key, 'effect' => $p->pivot->effect])),
            'permissions' => $this->when($withPermissions, fn () => $this->permissionKeys()->values()),
            'is_super_admin' => $this->when($withPermissions, fn () => $this->isSuperAdmin()),
        ];
    }
}
