<?php

namespace App\Http\Middleware;

use App\Services\FormSessionService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Authenticates client-facing form requests. The {form} route parameter is the form instance
 * ULID and must match the instance bound to the session cookie.
 */
class ResolveFormSession
{
    public function __construct(private readonly FormSessionService $sessions) {}

    public function handle(Request $request, Closure $next, string $allowPendingOtp = 'no'): Response
    {
        $formId = (string) $request->route('form');
        $session = preg_match('/^[0-9A-Za-z]{26}$/', $formId) ? $this->sessions->resolve($request, $formId) : null;

        if (! $session) {
            return response()->json([
                'message' => 'Your form session has expired or this link is no longer valid. Please open your secure link again.',
                'code' => 'form_session_invalid',
            ], 401);
        }

        if ($allowPendingOtp !== 'otp' && $session->needsOtp()) {
            return response()->json(['message' => 'Please enter the verification code we emailed you.', 'code' => 'otp_required'], 403);
        }

        $request->attributes->set('form_session', $session);

        return $next($request);
    }
}
