/**
 * CSRF guard for route handlers that write with the session cookie. Server Actions already check
 * the Origin; plain route handlers do not, so a browser on another site could send the cookie with
 * a form post. A request without browser headers (a script) still needs a valid session cookie.
 */
export function isCrossSiteRequest(headers: Headers): boolean {
  if (headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = headers.get("origin");
  if (origin === null) return false;
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}
