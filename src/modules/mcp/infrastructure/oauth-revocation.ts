/**
 * Queries over the OAuth grants of one user. Every statement is scoped by the user id, which callers take from
 * the session and never from the request.
 */
import { and, eq, inArray, or } from "drizzle-orm";
import type { Database } from "@/db";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from "@/db/schema";

/**
 * The deletes that disconnect the user's apps, or only `clientId`. Refresh tokens and consents go, so the app
 * cannot get new access tokens; the ones already issued are signed JWTs and stay valid until they expire.
 */
export function revocationDeletes(db: Pick<Database, "delete">, userId: string, clientId?: string) {
  if (!userId) throw new Error("A user id is required to revoke OAuth grants.");
  return [oauthAccessToken, oauthRefreshToken, oauthConsent].map((table) =>
    db.delete(table).where(
      clientId === undefined ? eq(table.userId, userId) : and(eq(table.userId, userId), eq(table.clientId, clientId)),
    ),
  );
}

/** The apps the user has connected: those holding a consent or a refresh token of theirs. */
export function connectedClientsQuery(db: Pick<Database, "select">, userId: string) {
  return db
    .select({ clientId: oauthClient.clientId, name: oauthClient.name })
    .from(oauthClient)
    .where(
      or(
        inArray(oauthClient.clientId, db.select({ id: oauthConsent.clientId }).from(oauthConsent).where(eq(oauthConsent.userId, userId))),
        inArray(oauthClient.clientId, db.select({ id: oauthRefreshToken.clientId }).from(oauthRefreshToken).where(eq(oauthRefreshToken.userId, userId))),
      ),
    )
    .orderBy(oauthClient.name);
}
