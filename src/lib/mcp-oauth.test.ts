/** The whole authorization of an MCP client against the real plugin configuration, on an in-memory database. */
import { requireMcpAuth } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { username } from "better-auth/plugins";
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { grantsTurnWrite, MCP_READ_SCOPE, MCP_WRITE_SCOPE } from "./mcp-config";
import { mcpOAuthPlugins } from "./mcp-oauth";

const ORIGIN = "http://localhost:3000";
const RESOURCE = `${ORIGIN}/api/mcp`;
const tables = ["user", "session", "account", "verification", "jwks", "oauthClient", "oauthResource", "oauthClientResource", "oauthRefreshToken", "oauthAccessToken", "oauthConsent", "oauthClientAssertion"];
const db: Record<string, Array<Record<string, unknown>>> = Object.fromEntries(tables.map((name) => [name, []]));

const auth = betterAuth({
  baseURL: ORIGIN,
  secret: randomBytes(32).toString("hex"),
  database: memoryAdapter(db),
  disabledPaths: ["/token"],
  emailAndPassword: { enabled: true },
  logger: { disabled: true },
  plugins: [username(), ...mcpOAuthPlugins(RESOURCE)],
});

const jar = new Map<string, string>();

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("origin", ORIGIN);
  if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
  const response = await auth.handler(new Request(new URL(path, ORIGIN), { ...init, headers, redirect: "manual" }));
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(";");
    const at = pair.indexOf("=");
    jar.set(pair.slice(0, at), pair.slice(at + 1));
  }
  return response;
}

const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });

beforeAll(async () => {
  await auth.api.signUpEmail({ body: { email: "ana@example.com", password: "password123", name: "Ana", username: "ana" } as never });
  // The guard reads the signing keys over HTTP: answer that from the same instance.
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => auth.handler(new Request(input, init)));
});
afterAll(() => vi.unstubAllGlobals());

describe("MCP OAuth flow", () => {
  it.each([
    ["a web client (claude.ai)", "https://claude.ai/api/mcp/auth_callback"],
    ["a loopback client that names no application type (Inspector, desktop apps)", "http://localhost:6274/oauth/callback"],
  ])("registers, signs in, consents and gets a token the endpoint accepts: %s", async (_name, redirectUri) => {
    jar.clear();
    const registered = await call("/api/auth/oauth2/register", post({ client_name: "Probe", redirect_uris: [redirectUri], token_endpoint_auth_method: "none" }));
    expect(registered.status).toBe(201);
    const { client_id: clientId } = await registered.json();

    const verifier = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: `${MCP_READ_SCOPE} offline_access`,
      state: "s1",
      resource: RESOURCE,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    const authorize = await call(`/api/auth/oauth2/authorize?${query}`);
    const login = new URL(authorize.headers.get("location")!, ORIGIN);
    expect(login.pathname).toBe("/login");

    const signIn = await (await call("/api/auth/sign-in/username", post({ username: "ana", password: "password123", oauth_query: login.search.slice(1) }))).json();
    const consentPage = new URL(signIn.url, ORIGIN);
    expect(consentPage.pathname).toBe("/consent");

    const consent = await (await call("/api/auth/oauth2/consent", post({ accept: true, oauth_query: consentPage.search.slice(1) }))).json();
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      code: new URL(consent.url).searchParams.get("code")!,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      resource: RESOURCE,
    });
    const token = await (await call("/api/auth/oauth2/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() })).json();
    expect(token.refresh_token).toBeTruthy();

    const guarded = requireMcpAuth(auth, (_request, claims) => Response.json({ sub: claims.sub }), { resource: RESOURCE, requiredScopes: [MCP_READ_SCOPE] });
    const response = await guarded(new Request(RESOURCE, { method: "POST", headers: { authorization: `Bearer ${token.access_token}` } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sub: db.user[0].id });
  });

  it("grants the write scope only when the app asks for it and the user consents", async () => {
    jar.clear();
    const redirectUri = "https://claude.ai/api/mcp/auth_callback";
    const { client_id: clientId } = await (await call("/api/auth/oauth2/register", post({ client_name: "Writer", redirect_uris: [redirectUri], token_endpoint_auth_method: "none" }))).json();
    const verifier = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: `${MCP_READ_SCOPE} ${MCP_WRITE_SCOPE} offline_access`,
      state: "s2",
      resource: RESOURCE,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    const login = new URL((await call(`/api/auth/oauth2/authorize?${query}`)).headers.get("location")!, ORIGIN);
    const signIn = await (await call("/api/auth/sign-in/username", post({ username: "ana", password: "password123", oauth_query: login.search.slice(1) }))).json();
    const consentPage = new URL(signIn.url, ORIGIN);
    expect(consentPage.searchParams.get("scope")?.split(" ")).toContain(MCP_WRITE_SCOPE);
    const consent = await (await call("/api/auth/oauth2/consent", post({ accept: true, oauth_query: consentPage.search.slice(1) }))).json();
    const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(consent.url).searchParams.get("code")!, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier, resource: RESOURCE });
    const token = await (await call("/api/auth/oauth2/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() })).json();

    const guarded = requireMcpAuth(auth, (_request, claims) => Response.json({ write: grantsTurnWrite(claims.scope) }), { resource: RESOURCE, requiredScopes: [MCP_READ_SCOPE] });
    const response = await guarded(new Request(RESOURCE, { method: "POST", headers: { authorization: `Bearer ${token.access_token}` } }));
    expect(await response.json()).toEqual({ write: true });
  });

  it("challenges a request without a token with the metadata address", async () => {
    const guarded = requireMcpAuth(auth, () => Response.json({}), { resource: RESOURCE, requiredScopes: [MCP_READ_SCOPE] });
    const response = await guarded(new Request(RESOURCE, { method: "POST" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource/api/mcp");
  });

  it("serves the discovery documents from the paths the app routes forward", async () => {
    const resource = await (await auth.handler(new Request(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`))).json();
    expect(resource).toMatchObject({ resource: RESOURCE, authorization_servers: [`${ORIGIN}/api/auth`], scopes_supported: [MCP_READ_SCOPE, MCP_WRITE_SCOPE] });
    const server = await auth.api.getOAuthServerConfig();
    expect(server).toMatchObject({ registration_endpoint: `${ORIGIN}/api/auth/oauth2/register` });
  });

  it("does not let a signed-in user manage clients or mint a token outside OAuth", async () => {
    expect((await call("/api/auth/oauth2/create-client", post({ redirect_uris: ["https://example.com/cb"] }))).status).toBe(401);
    expect((await call("/api/auth/token")).status).toBe(404);
  });
});
