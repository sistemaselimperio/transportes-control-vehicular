import { describe, expect, it } from "vitest";
import { checklistItemIdsMatching } from "./inspection-search";

describe("checklistItemIdsMatching", () => {
  it("returns every item of a section whose title matches", () => {
    const ids = checklistItemIdsMatching("frenos");
    expect(ids).toEqual(expect.arrayContaining(["brakes.pedal", "brakes.parking", "brakes.air-leaks"]));
    expect(ids).not.toContain("tires.front");
  });

  it("matches an item label, ignoring case and accents", () => {
    expect(checklistItemIdsMatching("LICENCIA DE CONDUCCION")).toContain("documents.driver-license");
    expect(checklistItemIdsMatching("revision tecnico")).toContain("documents.technical-review");
  });

  it("is empty when nothing matches or the term is blank", () => {
    expect(checklistItemIdsMatching("zzzz-no-existe")).toEqual([]);
    expect(checklistItemIdsMatching("   ")).toEqual([]);
  });
});
