<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\Permission;
use App\Models\Role;
use App\Models\TeamInvitation;
use App\Models\User;
use App\Notifications\TeamInvitationNotification;
use App\Services\AuditLogger;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TeamController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $query = User::query()->with('roles', 'directPermissions')->orderBy('name');
        if ($search = $request->string('search')->trim()->value()) {
            $query->where(fn ($q) => $q->where('name', 'like', "%{$search}%")->orWhere('email', 'like', "%{$search}%"));
        }
        if ($request->filled('role')) {
            $query->whereHas('roles', fn ($q) => $q->where('key', $request->string('role')));
        }

        return UserResource::collection($query->paginate(min(100, $request->integer('per_page', 50))));
    }

    /**
     * Lightweight list of active users for pickers (assignment, account manager).
     */
    public function directory(): JsonResponse
    {
        return response()->json(['data' => User::where('is_active', true)->with('roles:id,key,name')->orderBy('name')
            ->get(['id', 'name', 'email', 'department'])
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'department' => $u->department, 'roles' => $u->roles->pluck('key')])]);
    }

    public function invite(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:254'],
            'name' => ['nullable', 'string', 'max:255'],
            'role_id' => ['required', 'exists:roles,id'],
        ]);
        $email = mb_strtolower($data['email']);
        $role = Role::findOrFail($data['role_id']);

        if ($role->key === 'super_admin' && ! $request->user()->isSuperAdmin()) {
            throw ValidationException::withMessages(['role_id' => 'Only a Super Admin can invite another Super Admin.']);
        }
        if (User::withTrashed()->where('email', $email)->exists()) {
            throw ValidationException::withMessages(['email' => 'A team member with this email already exists.']);
        }

        $token = bin2hex(random_bytes(32));
        $invitation = DB::transaction(function () use ($email, $data, $role, $token, $request) {
            TeamInvitation::where('email', $email)->whereNull('accepted_at')->update(['revoked_at' => now()]);

            return TeamInvitation::create([
                'email' => $email,
                'name' => $data['name'] ?? null,
                'role_id' => $role->id,
                'token_hash' => hash('sha256', $token),
                'invited_by' => $request->user()->id,
                'expires_at' => now()->addDays(7),
            ]);
        });

        $url = rtrim((string) config('app.frontend_url'), '/').'/accept-invitation?token='.$token;
        Notification::route('mail', $email)->notify(new TeamInvitationNotification($url, $role->name, $request->user()->name));
        $this->audit->user($request->user(), 'team.invited', $invitation, ['email' => $email, 'role' => $role->key]);

        return response()->json(['data' => ['id' => $invitation->id, 'email' => $email, 'expires_at' => $invitation->expires_at->toIso8601String()]], 201);
    }

    public function invitations(): JsonResponse
    {
        return response()->json(['data' => TeamInvitation::with('role:id,name', 'inviter:id,name')
            ->whereNull('accepted_at')->whereNull('revoked_at')->where('expires_at', '>', now())->latest()->get()
            ->map(fn (TeamInvitation $i) => [
                'id' => $i->id, 'email' => $i->email, 'name' => $i->name, 'role' => $i->role?->name,
                'invited_by' => $i->inviter?->name, 'expires_at' => $i->expires_at?->toIso8601String(), 'created_at' => $i->created_at?->toIso8601String(),
            ])]);
    }

    public function revokeInvitation(Request $request, TeamInvitation $invitation): JsonResponse
    {
        $invitation->forceFill(['revoked_at' => now()])->save();
        $this->audit->user($request->user(), 'team.invitation_revoked', $invitation, ['email' => $invitation->email]);

        return response()->json(['data' => ['ok' => true]]);
    }

    public function update(Request $request, User $user): UserResource
    {
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'job_title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'department' => ['sometimes', 'nullable', 'string', 'max:50'],
            'is_active' => ['sometimes', 'boolean'],
            'role_ids' => ['sometimes', 'array', 'min:1'],
            'role_ids.*' => ['exists:roles,id'],
            'permissions' => ['sometimes', 'array'],
            'permissions.*.key' => ['required', Rule::in(Permissions::all())],
            'permissions.*.effect' => ['required', 'in:grant,deny'],
        ]);
        $actor = $request->user();

        if ($user->is($actor) && (isset($data['is_active']) && ! $data['is_active'])) {
            throw ValidationException::withMessages(['is_active' => 'You cannot deactivate your own account.']);
        }
        if (isset($data['role_ids']) || isset($data['permissions'])) {
            if (! $actor->hasPermission(Permissions::ROLES_MANAGE)) {
                abort(403, 'You do not have permission to change roles or permissions.');
            }
            $superAdminRole = Role::where('key', 'super_admin')->value('id');
            $grantsSuper = in_array($superAdminRole, $data['role_ids'] ?? [], true);
            if (($grantsSuper || $user->isSuperAdmin()) && ! $actor->isSuperAdmin()) {
                abort(403, 'Only a Super Admin can change Super Admin access.');
            }
            if ($user->isSuperAdmin() && isset($data['role_ids']) && ! $grantsSuper && $this->isLastSuperAdmin($user)) {
                throw ValidationException::withMessages(['role_ids' => 'At least one active Super Admin is required.']);
            }
        }

        DB::transaction(function () use ($user, $data, $actor) {
            $user->fill(array_intersect_key($data, array_flip(['name', 'job_title', 'department', 'is_active'])))->save();

            if (isset($data['role_ids'])) {
                $before = $user->roles()->pluck('key')->all();
                $user->roles()->sync(collect($data['role_ids'])->mapWithKeys(fn ($id) => [$id => ['created_at' => now()]])->all());
                $this->audit->user($actor, 'team.roles_changed', $user, ['before' => $before, 'after' => $user->roles()->pluck('key')->all()]);
            }
            if (isset($data['permissions'])) {
                $ids = Permission::whereIn('key', array_column($data['permissions'], 'key'))->pluck('id', 'key');
                $user->directPermissions()->sync(collect($data['permissions'])->mapWithKeys(fn ($p) => [$ids[$p['key']] => ['effect' => $p['effect'], 'created_at' => now()]])->all());
                $this->audit->user($actor, 'team.permissions_changed', $user, ['permissions' => $data['permissions']]);
            }
            if (array_key_exists('is_active', $data) && ! $data['is_active']) {
                DB::table('sessions')->where('user_id', $user->id)->delete();
                $this->audit->user($actor, 'team.deactivated', $user);
            }
        });

        $user->flushPermissionCache();

        return new UserResource($user->load('roles', 'directPermissions'));
    }

    private function isLastSuperAdmin(User $user): bool
    {
        return ! User::where('id', '!=', $user->id)->where('is_active', true)
            ->whereHas('roles', fn ($q) => $q->where('key', 'super_admin'))->exists();
    }

    public function roles(): JsonResponse
    {
        return response()->json(['data' => Role::with('permissions:id,key')->withCount('users')->orderBy('name')->get()
            ->map(fn (Role $r) => [
                'id' => $r->id, 'key' => $r->key, 'name' => $r->name, 'description' => $r->description,
                'department' => $r->department, 'is_system' => $r->is_system, 'users_count' => $r->users_count,
                'permissions' => $r->permissions->pluck('key'),
            ])]);
    }

    public function permissions(): JsonResponse
    {
        return response()->json(['data' => Permission::orderBy('group')->orderBy('key')->get(['key', 'name', 'group'])]);
    }

    public function updateRole(Request $request, Role $role): JsonResponse
    {
        if ($role->key === 'super_admin') {
            throw ValidationException::withMessages(['role' => 'The Super Admin role always has every permission.']);
        }
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:255'],
            'permissions' => ['sometimes', 'array'],
            'permissions.*' => [Rule::in(Permissions::all())],
        ]);

        $role->fill(array_intersect_key($data, array_flip(['name', 'description'])))->save();
        if (isset($data['permissions'])) {
            $role->permissions()->sync(Permission::whereIn('key', $data['permissions'])->pluck('id'));
        }
        $this->audit->user($request->user(), 'team.role_updated', $role, ['permissions' => $data['permissions'] ?? null]);

        return $this->roles();
    }

    public function storeRole(Request $request): JsonResponse
    {
        $data = $request->validate([
            'key' => ['required', 'string', 'max:64', 'regex:/^[a-z][a-z0-9_]+$/', 'unique:roles,key'],
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:255'],
            'department' => ['nullable', 'string', 'max:50'],
            'permissions' => ['array'],
            'permissions.*' => [Rule::in(Permissions::all())],
        ]);
        $role = Role::create(array_intersect_key($data, array_flip(['key', 'name', 'description', 'department'])) + ['is_system' => false]);
        $role->permissions()->sync(Permission::whereIn('key', $data['permissions'] ?? [])->pluck('id'));
        $this->audit->user($request->user(), 'team.role_created', $role);

        return $this->roles();
    }
}
