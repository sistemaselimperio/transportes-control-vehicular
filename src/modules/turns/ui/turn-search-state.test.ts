import { describe, expect, it } from "vitest";
import { panelTurns, plateOptions, filterByPlate, sentTerm, syncSearchDraft, type SearchDraft } from "./turn-search-state";

const draft = (over: Partial<SearchDraft> = {}): SearchDraft => ({ draft: "", seen: "", sent: [], ...over });

describe("syncSearchDraft", () => {
  it("keeps the state while the server's term has not changed", () => {
    const state = draft({ draft: "cem3", sent: ["cem"] });
    expect(syncSearchDraft(state, "")).toBe(state);
  });

  it("never rewrites what is being typed with the answer to an older request", () => {
    expect(syncSearchDraft(draft({ draft: "cem320", sent: ["ce", "cem320"] }), "ce")).toEqual({ draft: "cem320", seen: "ce", sent: ["cem320"] });
  });

  it("follows a change that did not come from typing (another range, a link)", () => {
    expect(syncSearchDraft(draft({ draft: "cem", seen: "cem", sent: [] }), "")).toEqual({ draft: "", seen: "", sent: [] });
  });

  it("remembers each term sent once", () => {
    expect(sentTerm(draft({ draft: "cem" }), "cem").sent).toEqual(["cem"]);
    expect(sentTerm(draft({ sent: ["cem"] }), "cem").sent).toEqual(["cem"]);
    expect(sentTerm(draft({ seen: "cem" }), "cem").sent).toEqual([]);
  });
});

describe("plate filter", () => {
  const turns = [{ plate: "BBB222" }, { plate: null }, { plate: "AAA111" }, { plate: "BBB222" }];

  it("lists each assigned plate once, sorted", () => {
    expect(plateOptions(turns.map((t) => t.plate))).toEqual(["AAA111", "BBB222"]);
  });

  it("keeps the requests of one plate, all of them without one", () => {
    expect(filterByPlate(turns, "BBB222")).toHaveLength(2);
    expect(filterByPlate(turns, "")).toHaveLength(4);
  });
});

describe("panelTurns", () => {
  const turns = [{ id: 1, date: "2026-12-01" }, { id: 2, date: "2026-12-01" }, { id: 3, date: "2026-12-02" }];

  it("gives the open request and every request of its jornada", () => {
    expect(panelTurns(2, turns)).toEqual({ current: turns[1], sameDay: [turns[0], turns[1]] });
  });

  it("is empty without an open request or when it is gone", () => {
    expect(panelTurns(null, turns)).toEqual({ current: undefined, sameDay: [] });
    expect(panelTurns(9, turns)).toEqual({ current: undefined, sameDay: [] });
  });
});
