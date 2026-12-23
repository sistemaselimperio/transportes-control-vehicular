import { drizzle } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import { connectedClientsQuery, revocationDeletes } from "./oauth-revocation";

const db = drizzle.mock();

describe("revocationDeletes", () => {
  it("deletes access tokens, refresh tokens and consents of that user only", () => {
    const queries = revocationDeletes(db, "user-1").map((query) => query.toSQL());

    expect(queries.map((query) => query.sql)).toEqual([
      'delete from "transportes"."oauth_access_token" where "transportes"."oauth_access_token"."user_id" = $1',
      'delete from "transportes"."oauth_refresh_token" where "transportes"."oauth_refresh_token"."user_id" = $1',
      'delete from "transportes"."oauth_consent" where "transportes"."oauth_consent"."user_id" = $1',
    ]);
    expect(queries.map((query) => query.params)).toEqual([["user-1"], ["user-1"], ["user-1"]]);
  });

  it("narrows to one app and still keeps the user condition", () => {
    const queries = revocationDeletes(db, "user-1", "client-9").map((query) => query.toSQL());

    for (const query of queries) {
      expect(query.sql).toMatch(/where \(.*"user_id" = \$1 and .*"client_id" = \$2\)$/);
      expect(query.params).toEqual(["user-1", "client-9"]);
    }
  });

  it("refuses to build a delete without a user", () => {
    expect(() => revocationDeletes(db, "")).toThrow();
  });
});

describe("connectedClientsQuery", () => {
  it("reads only the apps that hold a consent or refresh token of that user", () => {
    const { sql, params } = connectedClientsQuery(db, "user-1").toSQL();

    expect(sql).toContain('"oauth_consent"."user_id" = $1');
    expect(sql).toContain('"oauth_refresh_token"."user_id" = $2');
    expect(params).toEqual(["user-1", "user-1"]);
  });
});
