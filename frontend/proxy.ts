import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic route guard for the admin area: without a Laravel session cookie there is no way to be signed
 * in, so redirect to /login before rendering. Real authorization is always enforced by the Laravel API.
 */
const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME ?? "revcadence-client-os-session";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  if (pathname.startsWith("/admin") && !request.cookies.has(SESSION_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/admin/:path*"],
};
