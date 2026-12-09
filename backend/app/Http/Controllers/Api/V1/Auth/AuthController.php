<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\TwoFactorService;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function __construct(private readonly AuditLogger $audit, private readonly TwoFactorService $twoFactor) {}

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:500'],
            'remember' => ['sometimes', 'boolean'],
        ]);
        abort_unless($request->hasSession(), 400, 'Sign-in must be performed from the Revcadence web application.');

        $user = User::where('email', mb_strtolower($credentials['email']))->first();
        if (! $user || ! Hash::check($credentials['password'], $user->password)) {
            $this->audit->system('auth.login_failed', 'User', ['email' => $credentials['email']]);

            throw ValidationException::withMessages(['email' => 'These credentials do not match our records.']);
        }

        if (! $user->is_active) {
            throw ValidationException::withMessages(['email' => 'This account has been deactivated.']);
        }

        if ($user->hasTwoFactorEnabled()) {
            $request->session()->put('auth.two_factor', [
                'user_id' => $user->id,
                'remember' => (bool) ($credentials['remember'] ?? false),
                'expires_at' => now()->addMinutes(10)->timestamp,
            ]);

            return response()->json(['data' => ['two_factor_required' => true]]);
        }

        return $this->completeLogin($request, $user, (bool) ($credentials['remember'] ?? false));
    }

    public function verifyTwoFactor(Request $request): JsonResponse
    {
        $data = $request->validate([
            'code' => ['nullable', 'string', 'max:10'],
            'recovery_code' => ['nullable', 'string', 'max:50'],
        ]);

        $pending = $request->session()->get('auth.two_factor');
        if (! $pending || $pending['expires_at'] < now()->timestamp) {
            $request->session()->forget('auth.two_factor');

            throw ValidationException::withMessages(['code' => 'Your sign-in attempt expired. Please sign in again.']);
        }

        $user = User::find($pending['user_id']);
        $valid = $user && (
            (! empty($data['code']) && $this->twoFactor->verify($user, $data['code']))
            || (! empty($data['recovery_code']) && $this->twoFactor->useRecoveryCode($user, $data['recovery_code']))
        );

        if (! $valid) {
            $this->audit->user($user, 'auth.two_factor_failed');

            throw ValidationException::withMessages(['code' => 'The verification code is invalid.']);
        }

        $request->session()->forget('auth.two_factor');

        return $this->completeLogin($request, $user, (bool) $pending['remember']);
    }

    private function completeLogin(Request $request, User $user, bool $remember): JsonResponse
    {
        Auth::guard('web')->login($user, $remember);
        $request->session()->regenerate();

        $user->forceFill(['last_login_at' => now(), 'last_login_ip' => $request->ip()])->save();
        $this->audit->user($user, 'auth.login', $user);

        return response()->json(['data' => ['two_factor_required' => false, 'user' => new UserResource($user->load('roles'))]]);
    }

    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $this->audit->user($user, 'auth.logout');

        return response()->json(['data' => ['ok' => true]]);
    }

    public function me(Request $request): UserResource
    {
        return new UserResource($request->user()->load('roles', 'directPermissions'));
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'email', 'max:254']]);

        $user = User::where('email', mb_strtolower($request->string('email')))->where('is_active', true)->first();
        if ($user) {
            Password::broker()->sendResetLink(['email' => $user->email]);
        }

        // Identical response either way to avoid account enumeration.
        return response()->json(['data' => ['message' => 'If an account exists for that email, a reset link has been sent.']]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:200'],
            'email' => ['required', 'email', 'max:254'],
            'password' => ['required', 'confirmed', PasswordRule::defaults()],
        ]);

        $status = Password::broker()->reset($data, function (User $user, string $password) {
            $user->forceFill([
                'password' => $password,
                'password_changed_at' => now(),
                'remember_token' => null,
            ])->save();
            event(new PasswordReset($user));
            $this->audit->user($user, 'auth.password_reset', $user);
        });

        if ($status !== Password::PasswordReset) {
            throw ValidationException::withMessages(['email' => __($status)]);
        }

        return response()->json(['data' => ['message' => 'Your password has been reset. You can now sign in.']]);
    }
}
