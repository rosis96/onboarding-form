<?php

namespace App\Providers;

use App\Models\Client;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        Password::defaults(function () {
            $rule = Password::min(12)->letters()->mixedCase()->numbers();

            // Breached-password checks call an external API, so they only run in production.
            return $this->app->isProduction() ? $rule->uncompromised(3) : $rule;
        });

        ResetPassword::createUrlUsing(function (User $user, string $token) {
            return rtrim((string) config('app.frontend_url'), '/').'/reset-password?token='.$token.'&email='.urlencode($user->email);
        });

        $this->configureRateLimiting();
        $this->configureGates();
    }

    private function configureRateLimiting(): void
    {
        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(300)->by($request->user()?->id ?: $request->ip()));

        RateLimiter::for('login', fn (Request $request) => [
            Limit::perMinute(5)->by(mb_strtolower((string) $request->input('email')).'|'.$request->ip()),
            Limit::perMinute(20)->by($request->ip()),
        ]);

        RateLimiter::for('password-reset', fn (Request $request) => Limit::perHour(5)->by($request->ip()));

        RateLimiter::for('form-session', fn (Request $request) => Limit::perMinute(10)->by($request->ip()));

        RateLimiter::for('public-forms', fn (Request $request) => Limit::perMinute(180)->by($request->ip()));

        RateLimiter::for('uploads', fn (Request $request) => Limit::perMinute(30)->by($request->user()?->id ?: $request->ip()));

        RateLimiter::for('otp', fn (Request $request) => Limit::perMinute(5)->by($request->ip()));

        RateLimiter::for('webhooks', fn (Request $request) => Limit::perMinute(120)->by($request->ip()));
    }

    private function configureGates(): void
    {
        Gate::before(fn (User $user) => $user->is_active && $user->isSuperAdmin() ? true : null);

        Gate::define('view-client', fn (User $user, Client $client) => $user->canAccessClient($client));

        Gate::define('update-client', fn (User $user, Client $client) => $user->canAccessClient($client) && $user->hasPermission('clients.update'));

        /**
         * Department-scoped data areas: senders, icp, blocklists, ... with "view" or "manage".
         */
        Gate::define('client-area', fn (User $user, Client $client, string $area, string $action = 'view') => $user->canAccessClient($client)
            && ($user->hasPermission("{$area}.{$action}") || ($action === 'view' && $user->hasPermission("{$area}.manage"))));

        Gate::define('client-permission', fn (User $user, Client $client, string $permission) => $user->canAccessClient($client) && $user->hasPermission($permission));
    }
}
