/**
 * Where an app authorization sends the user back, as shown on the consent page: the host of a web URI, or the
 * whole URI when it has none (custom schemes such as `com.app:/cb`). Null when there is no usable URI.
 */
export function redirectDestination(redirectUri: string | string[] | undefined): string | null {
  if (typeof redirectUri !== "string" || !URL.canParse(redirectUri)) return null;
  return new URL(redirectUri).host || redirectUri;
}
