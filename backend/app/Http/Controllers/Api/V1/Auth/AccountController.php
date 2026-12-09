<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\NotificationPreference;
use App\Services\AuditLogger;
use App\Services\TwoFactorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AccountController extends Controller
{
    public function __construct(private readonly AuditLogger $audit, private readonly TwoFactorService $twoFactor) {}

    public function update(Request $request): UserResource
    {
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'job_title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'timezone' => ['sometimes', 'required', 'timezone:all'],
        ]);

        $user = $request->user();
        $user->fill($data)->save();
        $this->audit->user($user, 'account.updated', $user, ['fields' => array_keys($data)]);

        return new UserResource($user->load('roles'));
    }

    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'current_password:web'],
            'password' => ['required', 'confirmed', 'different:current_password', Password::defaults()],
        ]);

        $user = $request->user();
        $user->forceFill(['password' => $data['password'], 'password_changed_at' => now()])->save();

        // End every other session for this user.
        DB::table('sessions')->where('user_id', $user->id)->where('id', '!=', $request->session()->getId())->delete();

        $this->audit->user($user, 'account.password_changed', $user);

        return response()->json(['data' => ['message' => 'Password updated.']]);
    }

    public function beginTwoFactor(Request $request): JsonResponse
    {
        $request->validate(['password' => ['required', 'current_password:web']]);
        $user = $request->user();
        if ($user->hasTwoFactorEnabled()) {
            throw ValidationException::withMessages(['password' => 'Two-factor authentication is already enabled.']);
        }

        return response()->json(['data' => $this->twoFactor->begin($user)]);
    }

    public function confirmTwoFactor(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:10']]);
        $user = $request->user();
        $codes = $this->twoFactor->confirm($user, $request->string('code'));
        if ($codes === null) {
            throw ValidationException::withMessages(['code' => 'The code is invalid. Check your authenticator app and try again.']);
        }
        $this->audit->user($user, 'account.two_factor_enabled', $user);

        return response()->json(['data' => ['recovery_codes' => $codes]]);
    }

    public function disableTwoFactor(Request $request): JsonResponse
    {
        $request->validate(['password' => ['required', 'current_password:web']]);
        $this->twoFactor->disable($request->user());
        $this->audit->user($request->user(), 'account.two_factor_disabled', $request->user());

        return response()->json(['data' => ['ok' => true]]);
    }

    public function regenerateRecoveryCodes(Request $request): JsonResponse
    {
        $request->validate(['password' => ['required', 'current_password:web']]);
        $user = $request->user();
        if (! $user->hasTwoFactorEnabled()) {
            throw ValidationException::withMessages(['password' => 'Two-factor authentication is not enabled.']);
        }
        $codes = $this->twoFactor->generateRecoveryCodes();
        $user->forceFill(['two_factor_recovery_codes' => $codes])->save();
        $this->audit->user($user, 'account.recovery_codes_regenerated', $user);

        return response()->json(['data' => ['recovery_codes' => $codes]]);
    }

    public function notificationPreferences(Request $request): JsonResponse
    {
        $types = ['new_submission', 'clarification_response', 'calendar_failure', 'export_completed', 'readiness_change'];
        $stored = NotificationPreference::where('user_id', $request->user()->id)->get()->keyBy('notification_type');

        return response()->json(['data' => collect($types)->map(fn ($type) => [
            'type' => $type,
            'mail' => $stored[$type]->mail ?? true,
            'database' => $stored[$type]->database ?? true,
        ])->values()]);
    }

    public function updateNotificationPreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'preferences' => ['required', 'array', 'max:20'],
            'preferences.*.type' => ['required', 'string', 'in:new_submission,clarification_response,calendar_failure,export_completed,readiness_change'],
            'preferences.*.mail' => ['required', 'boolean'],
            'preferences.*.database' => ['required', 'boolean'],
        ]);

        foreach ($data['preferences'] as $preference) {
            NotificationPreference::updateOrCreate(
                ['user_id' => $request->user()->id, 'notification_type' => $preference['type']],
                ['mail' => $preference['mail'], 'database' => $preference['database']],
            );
        }

        return $this->notificationPreferences($request);
    }
}
