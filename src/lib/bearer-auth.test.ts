import { describe, expect, it } from "vitest";
import { bearerMatches } from "./bearer-auth";

describe("bearerMatches", () => {
  it("accepts the right key", () => {
    expect(bearerMatches("Bearer s3cret-key", "s3cret-key")).toBe(true);
  });

  it("is case-insensitive on the scheme only", () => {
    expect(bearerMatches("bearer s3cret-key", "s3cret-key")).toBe(true);
    expect(bearerMatches("Bearer S3CRET-KEY", "s3cret-key")).toBe(false);
  });

  it("refuses a wrong key of the same or another length", () => {
    expect(bearerMatches("Bearer s3cret-kez", "s3cret-key")).toBe(false);
    expect(bearerMatches("Bearer s3cret", "s3cret-key")).toBe(false);
    expect(bearerMatches("Bearer s3cret-key-and-more", "s3cret-key")).toBe(false);
  });

  it("refuses a missing or malformed header", () => {
    expect(bearerMatches(null, "s3cret-key")).toBe(false);
    expect(bearerMatches("", "s3cret-key")).toBe(false);
    expect(bearerMatches("s3cret-key", "s3cret-key")).toBe(false);
    expect(bearerMatches("Basic s3cret-key", "s3cret-key")).toBe(false);
    expect(bearerMatches("Bearer ", "s3cret-key")).toBe(false);
  });

  it("never accepts anything against an empty expected key", () => {
    expect(bearerMatches("Bearer ", "")).toBe(false);
    expect(bearerMatches("Bearer x", "")).toBe(false);
  });
});
