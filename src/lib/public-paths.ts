/** The paths served without a session (see `proxy.ts`) and the headers the sensitive ones carry. */

// The signing links are /firmar/<token>; the token is validated by the page itself.
const SIGNING_PATH = /^\/firmar\/[^/]+$/;

export function isPublicPath(pathname: string): boolean {
  // A cookie may belong to a session that no longer exists, so /login is never redirected: the page validates the real session.
  // /preoperacional: drivers fill the daily inspection in without an account; its server action posts to this same path.
  // /firmar/<token>: a worker signs a document shared with them; its server action posts to the same path.
  return pathname === "/login" || pathname === "/preoperacional" || SIGNING_PATH.test(pathname);
}

/** A signing page shows a person's document: never cached, never indexed. */
export function publicPageHeaders(pathname: string): Record<string, string> {
  return SIGNING_PATH.test(pathname) ? { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } : {};
}
