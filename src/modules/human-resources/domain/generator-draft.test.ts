import { describe, expect, it } from "vitest";
import { DRAFT_MAX_AGE_MS, parseDraft, serializeDraft, type GeneratorDraft } from "./generator-draft";

const NOW = new Date("2026-12-17T15:00:00Z");
const known = { templateIds: new Set(["t1", "t2"]), employeeIds: new Set(["e1"]) };

const draft = (over: Partial<GeneratorDraft> = {}): GeneratorDraft => ({
  templateId: "t1",
  employeeId: "e1",
  extra: "Nota",
  extraPos: "end",
  input: { days: 3 },
  savedAt: NOW.toISOString(),
  ...over,
});

describe("generator draft", () => {
  it("round-trips a draft", () => {
    expect(parseDraft(serializeDraft(draft()), NOW, known)).toEqual(draft());
  });

  it("returns null for empty, malformed or foreign storage values", () => {
    expect(parseDraft(null, NOW, known)).toBeNull();
    expect(parseDraft("{nope", NOW, known)).toBeNull();
    expect(parseDraft(JSON.stringify({ foo: 1 }), NOW, known)).toBeNull();
    expect(parseDraft(JSON.stringify([1, 2]), NOW, known)).toBeNull();
  });

  it("drops a draft whose template no longer exists", () => {
    expect(parseDraft(serializeDraft(draft({ templateId: "gone" })), NOW, known)).toBeNull();
  });

  it("keeps the template but forgets an employee that no longer exists, with their form edits", () => {
    expect(parseDraft(serializeDraft(draft({ employeeId: "gone" })), NOW, known)).toEqual(draft({ employeeId: "", input: undefined }));
  });

  it("drops a draft older than the maximum age", () => {
    const old = new Date(NOW.getTime() - DRAFT_MAX_AGE_MS - 1).toISOString();
    expect(parseDraft(serializeDraft(draft({ savedAt: old })), NOW, known)).toBeNull();
  });

  it("falls back to the end position when the saved one is not a string", () => {
    const raw = JSON.stringify({ ...draft(), extraPos: 4 });
    expect(parseDraft(raw, NOW, known)?.extraPos).toBe("end");
  });

  it("does not serialize a draft without a template", () => {
    expect(serializeDraft(draft({ templateId: "" }))).toBeNull();
  });
});
