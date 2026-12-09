<?php

use App\Http\Middleware\EnsurePermission;
use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\ResolveFormSession;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        $middleware->trustProxies(at: explode(',', (string) env('TRUSTED_PROXIES', '127.0.0.1')));
        $middleware->encryptCookies(except: ['rc_fs_onboarding', 'rc_fs_infrastructure']);
        $middleware->validateCsrfTokens(except: ['api/v1/webhooks/*', 'api/v1/integrations/*/callback']);
        $middleware->append(SecurityHeaders::class);
        $middleware->alias([
            'permission' => EnsurePermission::class,
            'active' => EnsureUserIsActive::class,
            'form.session' => ResolveFormSession::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // Never log raw request input; it may contain secure tokens or credentials.
        $exceptions->dontFlash(['password', 'password_confirmation', 'current_password', 'token', 'code', 'personal_access_token']);

        $exceptions->render(function (ValidationException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json(['message' => $e->getMessage(), 'code' => 'validation_failed', 'errors' => $e->errors()], $e->status);
            }
        });
        $exceptions->render(function (AuthenticationException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json(['message' => 'Unauthenticated.', 'code' => 'unauthenticated'], 401);
            }
        });
        $exceptions->render(function (AuthorizationException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json(['message' => $e->getMessage() ?: 'You do not have permission to perform this action.', 'code' => 'forbidden'], 403);
            }
        });
        $exceptions->render(function (NotFoundHttpException|ModelNotFoundException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json(['message' => 'Resource not found.', 'code' => 'not_found'], 404);
            }
        });
        $exceptions->render(function (HttpExceptionInterface $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }
            $status = $e->getStatusCode();
            if ($status === 429) {
                return response()->json(['message' => 'Too many requests. Please slow down.', 'code' => 'rate_limited'], 429, $e->getHeaders());
            }
            $codes = [400 => 'bad_request', 401 => 'unauthenticated', 403 => 'forbidden', 404 => 'not_found', 409 => 'conflict', 410 => 'gone', 419 => 'session_expired', 422 => 'unprocessable', 423 => 'form_locked'];
            if (isset($codes[$status])) {
                $message = $e->getMessage() !== '' ? $e->getMessage() : match ($status) {
                    403 => 'You do not have permission to perform this action.',
                    419 => 'Your session expired. Refresh the page and try again.',
                    default => 'The request could not be completed.',
                };

                return response()->json(['message' => $message, 'code' => $codes[$status]], $status, $e->getHeaders());
            }

            return null;
        });
    })->create();
