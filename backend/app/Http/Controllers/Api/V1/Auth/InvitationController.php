<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\TeamInvitation;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class InvitationController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    private function find(string $token): TeamInvitation
    {
        $invitation = TeamInvitation::where('token_hash', hash('sha256', $token))->with('role')->first();
        if (! $invitation || $invitation->accepted_at || $invitation->revoked_at || $invitation->expires_at?->isPast()) {
            abort(404);
        }

        return $invitation;
    }

    public function show(string $token): JsonResponse
    {
        $invitation = $this->find($token);

        return response()->json(['data' => [
            'email' => $invitation->email,
            'name' => $invitation->name,
            'role' => $invitation->role->name,
            'expires_at' => $invitation->expires_at?->toIso8601String(),
        ]]);
    }

    public function accept(Request $request, string $token): JsonResponse
    {
        $invitation = $this->find($token);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'password' => ['required', 'confirmed', Password::defaults()],
        ]);

        if (User::withTrashed()->where('email', $invitation->email)->exists()) {
            throw ValidationException::withMessages(['email' => 'An account with this email already exists.']);
        }

        $user = DB::transaction(function () use ($invitation, $data) {
            $user = User::create([
                'name' => $data['name'],
                'email' => $invitation->email,
                'password' => $data['password'],
                'department' => $invitation->role->department,
                'is_active' => true,
            ]);
            $user->forceFill(['email_verified_at' => now(), 'password_changed_at' => now()])->save();
            $user->roles()->attach($invitation->role_id, ['created_at' => now()]);
            $invitation->forceFill(['accepted_at' => now()])->save();

            return $user;
        });

        $this->audit->user($user, 'team.invitation_accepted', $user, ['role' => $invitation->role->key]);
        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json(['data' => ['user' => new UserResource($user->load('roles'))]], 201);
    }
}
