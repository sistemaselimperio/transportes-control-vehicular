/**
 * RFC 8414 metadata of the authorization server. The issuer is `<origin>/api/auth`, so clients ask for
 * `/.well-known/oauth-authorization-server/api/auth`; older ones ask at the root.
 */
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";

const metadata = oauthProviderAuthServerMetadata(auth);

export function GET(request: Request) {
  return metadata(request);
}
