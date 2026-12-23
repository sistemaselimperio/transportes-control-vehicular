import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { db, schema } from "@/db";
import { resolveMcpResource } from "@/lib/mcp-config";
import { mcpOAuthPlugins } from "@/lib/mcp-oauth";

/**
 * Vercel serves the app under several hosts (production domain, team alias, branch and deployment
 * URLs). BETTER_AUTH_URL names only one, so the others are trusted from Vercel's system variables;
 * without this, auth requests from any other host fail with "Invalid origin".
 */
const vercelOrigins = [
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_URL,
]
  .filter((host): host is string => !!host)
  .map((host) => `https://${host}`);

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  trustedOrigins: vercelOrigins,
  emailAndPassword: {
    enabled: true,
    // Users are created by seed/admin tooling, never by sign-up.
    disableSignUp: true,
  },
  user: {
    additionalFields: {
      // Read-only for clients: the role is only ever written by seed/admin tooling.
      role: { type: "string", required: true, defaultValue: "staff", input: false },
      // Same for the theme.
      theme: { type: "string", required: true, defaultValue: "yellow", input: false },
      // Same for the petty-cash access flag.
      hasPettyCash: { type: "boolean", required: true, defaultValue: false, input: false },
      // Same for the cotero-payments access flag.
      hasCoteroPayments: { type: "boolean", required: true, defaultValue: false, input: false },
      // Same for the daily-cash access flag.
      hasDailyCash: { type: "boolean", required: true, defaultValue: false, input: false },
      // Same for the owner whose daily cash chain this user is a member of.
      dailyCashMemberOf: { type: "string", required: false, input: false },
      // Same for the human-resources access flag.
      hasHumanResources: { type: "boolean", required: true, defaultValue: false, input: false },
      // Same for the enturnamientos flags.
      canAdminTurns: { type: "boolean", required: true, defaultValue: false, input: false },
      canEnturn: { type: "boolean", required: true, defaultValue: false, input: false },
      // Same for the flag that makes every turn stop pick a client and finca from the catalog.
      requiresClientLocation: { type: "boolean", required: true, defaultValue: false, input: false },
      // Same for the flag that makes every turn stop pick a company point.
      requiresCompanyPoint: { type: "boolean", required: true, defaultValue: false, input: false },
    },
  },
  rateLimit: {
    // The default sign-in rule (3 per 10 s) still allows ~1,000 guesses an hour per IP. This caps it
    // at 20 per 15 min, room for an office sharing one IP. In memory: the app runs as one container.
    customRules: {
      "/sign-in/username": { window: 15 * 60, max: 20 },
    },
  },
  // The session-to-JWT endpoint of the jwt plugin is not used: tokens are only issued through OAuth.
  disabledPaths: ["/token"],
  plugins: [
    username(),
    // OAuth authorization server for the MCP endpoint (`/api/mcp`).
    ...mcpOAuthPlugins(resolveMcpResource(process.env)),
    nextCookies(), // must be the last plugin
  ],
});
