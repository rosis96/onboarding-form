<?php

namespace App\Models;

use App\Support\Permissions;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Collection;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, HasUlids, Notifiable, SoftDeletes;

    protected $fillable = ['name', 'email', 'password', 'job_title', 'department', 'timezone', 'is_active'];

    protected $hidden = ['password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes'];

    /** @var Collection<int, string>|null */
    protected ?Collection $resolvedPermissions = null;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
            'two_factor_secret' => 'encrypted',
            'two_factor_recovery_codes' => 'encrypted:array',
            'two_factor_confirmed_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password_changed_at' => 'datetime',
        ];
    }

    public function roles(): BelongsToMany
    {
        return $this->belongsToMany(Role::class, 'user_roles')->withPivot('created_at');
    }

    public function directPermissions(): BelongsToMany
    {
        return $this->belongsToMany(Permission::class, 'user_permissions')->withPivot('effect');
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(ClientAssignment::class);
    }

    public function isSuperAdmin(): bool
    {
        return $this->roles->contains('key', 'super_admin');
    }

    /**
     * Effective permission keys: role grants plus direct grants, minus direct denies.
     *
     * @return Collection<int, string>
     */
    public function permissionKeys(): Collection
    {
        if ($this->resolvedPermissions !== null) {
            return $this->resolvedPermissions;
        }

        if ($this->isSuperAdmin()) {
            return $this->resolvedPermissions = collect(Permissions::all());
        }

        $this->loadMissing('roles.permissions', 'directPermissions');

        $fromRoles = $this->roles->flatMap(fn (Role $role) => $role->permissions->pluck('key'));
        $granted = $this->directPermissions->where('pivot.effect', 'grant')->pluck('key');
        $denied = $this->directPermissions->where('pivot.effect', 'deny')->pluck('key');

        return $this->resolvedPermissions = $fromRoles->merge($granted)->unique()->diff($denied)->values();
    }

    public function hasPermission(string $permission): bool
    {
        return $this->is_active && $this->permissionKeys()->contains($permission);
    }

    public function flushPermissionCache(): void
    {
        $this->resolvedPermissions = null;
        $this->unsetRelation('roles');
        $this->unsetRelation('directPermissions');
    }

    public function hasTwoFactorEnabled(): bool
    {
        return $this->two_factor_secret !== null && $this->two_factor_confirmed_at !== null;
    }

    public function canAccessClient(Client $client): bool
    {
        if ($this->hasPermission(Permissions::CLIENTS_VIEW_ALL)) {
            return true;
        }

        if (! $this->hasPermission(Permissions::CLIENTS_VIEW)) {
            return false;
        }

        return $client->account_manager_id === $this->id
            || $client->assignments()->where('user_id', $this->id)->exists();
    }
}
