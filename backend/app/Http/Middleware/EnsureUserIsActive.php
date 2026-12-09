<?php

namespace App\Http\Middleware;

use App\Services\SettingsService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user || ! $user->is_active || $user->trashed()) {
            Auth::guard('web')->logout();

            return response()->json(['message' => 'Your account is inactive.', 'code' => 'inactive'], 401);
        }

        $requires2fa = (bool) app(SettingsService::class)->get('security.require_admin_2fa', false);
        if ($requires2fa && ! $user->hasTwoFactorEnabled() && ! $request->is('api/v1/auth/*', 'api/v1/account/*')) {
            return response()->json(['message' => 'Two-factor authentication must be enabled for your account.', 'code' => 'two_factor_setup_required'], 403);
        }

        return $next($request);
    }
}
