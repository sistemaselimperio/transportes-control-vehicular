import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath, publicPageHeaders } from "@/lib/public-paths";

/**
 * Optimistic gate: redirects unauthenticated requests to /login based on the
 * session cookie only. Real session validation happens in the (app) layout.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(getSessionCookie(request));

  // Public paths (login, the daily inspection form, the signing links) never need the session cookie.
  if (isPublicPath(pathname)) {
    const response = NextResponse.next();
    for (const [name, value] of Object.entries(publicPageHeaders(pathname))) response.headers.set(name, value);
    return response;
  }
  if (!hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico).*)"],
};
