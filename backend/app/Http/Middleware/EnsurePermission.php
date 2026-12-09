<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Route-level permission gate: `permission:clients.create` or `permission:a|b` (any of).
 */
class EnsurePermission
{
    public function handle(Request $request, Closure $next, string $permissions): Response
    {
        $user = $request->user();
        foreach (explode('|', $permissions) as $permission) {
            if ($user && $user->hasPermission($permission)) {
                return $next($request);
            }
        }

        throw new AuthorizationException('You do not have permission to perform this action.');
    }
}
