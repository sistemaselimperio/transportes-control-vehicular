import { describe, expect, it } from "vitest";
import { FORM_DRAFT_MAX_AGE_MS, parseFormDraft, serializeFormDraft } from "./form-draft";

const NOW = new Date("2026-12-17T16:00:00Z");

describe("form draft", () => {
  it("round-trips the typed values", () => {
    const raw = serializeFormDraft({ firstName: "Ana", cedula: "123" }, NOW);
    expect(parseFormDraft(raw, NOW)).toEqual({ firstName: "Ana", cedula: "123" });
  });

  it("keeps only string values", () => {
    const raw = JSON.stringify({ savedAt: NOW.toISOString(), values: { firstName: "Ana", age: 3, file: {} } });
    expect(parseFormDraft(raw, NOW)).toEqual({ firstName: "Ana" });
  });

  it("does not serialize a form where nothing was typed", () => {
    expect(serializeFormDraft({ firstName: "", notes: "  " }, NOW)).toBeNull();
  });

  it("returns null for missing, malformed or stale values", () => {
    expect(parseFormDraft(null, NOW)).toBeNull();
    expect(parseFormDraft("{oops", NOW)).toBeNull();
    expect(parseFormDraft(JSON.stringify({ values: { a: "b" } }), NOW)).toBeNull();
    const old = new Date(NOW.getTime() - FORM_DRAFT_MAX_AGE_MS - 1);
    expect(parseFormDraft(serializeFormDraft({ a: "b" }, old), NOW)).toBeNull();
  });
});
