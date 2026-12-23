"use client";

import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";
import { usernameClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  // oauthProviderClient sends the signed authorization query of the current page with sign-in and consent.
  plugins: [usernameClient(), oauthProviderClient()],
});
