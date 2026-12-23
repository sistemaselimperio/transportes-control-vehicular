import { describe, expect, it } from "vitest";
import { parseDraft, serializeDraft, type GeneratorDraft } from "./generator-draft";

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

  it("lasts only the day it was saved, by the Bogotá calendar", () => {
    const at = (savedAt: string, now: string) => parseDraft(serializeDraft(draft({ savedAt })), new Date(now), known);
    // 00:05 and 23:55 of December 17 in Bogotá: another UTC day, the same day of work.
    expect(at("2026-12-17T05:05:00.000Z", "2026-12-18T04:55:00Z")).not.toBeNull();
    // 23:55 of the 17th and 00:05 of the 18th.
    expect(at("2026-12-18T04:55:00.000Z", "2026-12-18T05:05:00Z")).toBeNull();
  });

  it("falls back to the end position when the saved one is not a string", () => {
    const raw = JSON.stringify({ ...draft(), extraPos: 4 });
    expect(parseDraft(raw, NOW, known)?.extraPos).toBe("end");
  });

  it("does not serialize a draft without a template", () => {
    expect(serializeDraft(draft({ templateId: "" }))).toBeNull();
  });
});
