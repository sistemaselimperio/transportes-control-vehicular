import { describe, expect, it } from "vitest";
import { compactNumber, foldSearchText, matchTurnSearch, parseTurnSearch, searchMatchText, searchPatterns, turnSearchQuery, turnSearchRequest } from "./turn-search";
import type { StopRow } from "./turn-stops";

const stop = (id: number, over: Partial<StopRow> = {}): StopRow => ({
  id,
  position: id,
  status: "activa",
  remissionNumber: null,
  destination: null,
  mapsUrl: null,
  weightTons: 1,
  hasFile: false,
  location: null,
  point: null,
  ...over,
});

const location = { clientId: 1, clientName: "Agro El Rosal", locationId: 2, locationName: "Finca La Peña", address: "Vereda Oculta", mapsUrl: null, latitude: null, longitude: null };
const point = { pointId: 3, label: "CUB — Cucaita", address: "Calle 9", mapsUrl: null, latitude: null, longitude: null };

const turn = (stops: StopRow[], over: { remissionNumber?: string | null; destination?: string } = {}) => ({ remissionNumber: null, destination: "", stops, ...over });

describe("foldSearchText", () => {
  it("ignores case, accents and runs of white space", () => {
    expect(foldSearchText("  Finca  LA\nPeña Ó ")).toBe(" finca la pena o ");
    // A decomposed accent (letter plus combining mark) folds too.
    expect(foldSearchText("Boyaca\u0301")).toBe("boyaca");
  });

  it("drops dashes and spaces to compare remission numbers", () => {
    expect(compactNumber(foldSearchText("CEM - 320"))).toBe("cem320");
    expect(compactNumber(foldSearchText("CEM–320"))).toBe("cem320");
  });
});

describe("parseTurnSearch", () => {
  it("is active from two characters after trimming and normalization", () => {
    expect(parseTurnSearch("  cem   320 ")).toBe("cem 320");
    expect(parseTurnSearch("ce")).toBe("ce");
    expect(parseTurnSearch(" c ")).toBe("");
    expect(parseTurnSearch("e\u0301")).toBe("");
    expect(parseTurnSearch(undefined)).toBe("");
    expect(parseTurnSearch(["ab", "cd"])).toBe("ab");
  });

  it("caps the length", () => {
    expect(parseTurnSearch("a".repeat(300))).toHaveLength(100);
  });
});

describe("searchPatterns", () => {
  it("escapes the LIKE wildcards", () => {
    expect(searchPatterns("50%_\\").text).toBe("%50\\%\\_\\\\%");
  });

  it("builds the remission pattern without dashes and spaces", () => {
    expect(searchPatterns("Cem 320")).toEqual({ text: "%cem 320%", number: "%cem320%" });
  });

  it("has no remission pattern when nothing but punctuation is left", () => {
    expect(searchPatterns("--").number).toBeNull();
    expect(searchPatterns("- -").number).toBeNull();
    expect(searchPatterns("%%").number).toBeNull();
  });
});

describe("matchTurnSearch", () => {
  it("finds a remission number by its digits or without the dash", () => {
    const request = turn([stop(1, { remissionNumber: "CEM-320" })]);
    expect(matchTurnSearch(request, "320")).toHaveLength(1);
    expect(matchTurnSearch(request, "cem320")).toHaveLength(1);
    expect(matchTurnSearch(request, "CEM 320")).toHaveLength(1);
    expect(matchTurnSearch(request, "321")).toEqual([]);
  });

  it("finds client, finca, company point and typed address ignoring case and accents", () => {
    const request = turn([stop(1, { location }), stop(2, { point }), stop(3, { destination: "Cra 5\nChiquinquirá - Boyacá" })]);
    expect(matchTurnSearch(request, "rosal").map((m) => m.number)).toEqual([1]);
    expect(matchTurnSearch(request, "la pena").map((m) => m.number)).toEqual([1]);
    expect(matchTurnSearch(request, "cucaita").map((m) => m.number)).toEqual([2]);
    expect(matchTurnSearch(request, "chiquinquira - boyaca").map((m) => m.number)).toEqual([3]);
  });

  it("looks at cancelled stops too and marks them, numbering every stop by position", () => {
    const request = turn([stop(2, { position: 2, status: "cancelada", remissionNumber: "CEM-9", location }), stop(1, { remissionNumber: "CEM-1" })]);
    expect(matchTurnSearch(request, "cem9")).toEqual([{ number: 2, remissionNumber: "CEM-9", place: "Agro El Rosal · Finca La Peña", cancelled: true }]);
  });

  it("falls back to the legacy fields of a request without stops", () => {
    const request = turn([], { remissionNumber: "RM3-38704", destination: "Tunja" });
    expect(matchTurnSearch(request, "rm338704")).toEqual([{ number: null, remissionNumber: "RM3-38704", place: "Tunja", cancelled: false }]);
    expect(matchTurnSearch(request, "tunja")).toHaveLength(1);
    expect(matchTurnSearch(request, "cali")).toEqual([]);
  });

  it("does not match everything with a punctuation term", () => {
    expect(matchTurnSearch(turn([stop(1, { remissionNumber: "CEM320", destination: "Tunja" })]), "--")).toEqual([]);
  });
});

describe("searchMatchText", () => {
  it("names the stop, its remission and place, marking a cancelled one", () => {
    expect(searchMatchText({ number: 2, remissionNumber: "CEM-9", place: "Cra 5\nTunja", cancelled: true })).toBe("Parada 2 (cancelada): CEM-9 · Cra 5 Tunja");
    expect(searchMatchText({ number: 1, remissionNumber: null, place: "Finca", cancelled: false })).toBe("Parada 1: Sin remisión · Finca");
    expect(searchMatchText({ number: null, remissionNumber: "CEM-1", place: "", cancelled: false })).toBe("CEM-1");
  });
});

describe("turnSearchRequest", () => {
  const admin = { canAdmin: true };

  it("is ignored for whoever does not administer the turns", () => {
    expect(turnSearchRequest({ canAdmin: false }, { buscar: "cem320", placa: "AAA111" })).toBeNull();
  });

  it("reads the term and the plate for the admin", () => {
    expect(turnSearchRequest(admin, { buscar: " cem320 ", placa: "AAA111" })).toEqual({ term: "cem320", plate: "AAA111" });
    expect(turnSearchRequest(admin, { buscar: "cem320" })).toEqual({ term: "cem320", plate: "" });
  });

  it("is null without a long enough term, even with a plate", () => {
    expect(turnSearchRequest(admin, { buscar: "c", placa: "AAA111" })).toBeNull();
    expect(turnSearchRequest(admin, {})).toBeNull();
  });
});

describe("turnSearchQuery", () => {
  it("adds the search and the plate keeping the other params", () => {
    expect(turnSearchQuery("?desde=2026-12-01&hasta=2026-12-05", { term: "cem", plate: "AAA111" })).toBe("desde=2026-12-01&hasta=2026-12-05&buscar=cem&placa=AAA111");
  });

  it("drops both when the search is over: the plate only goes to the server with a text", () => {
    expect(turnSearchQuery("desde=2026-12-01&buscar=cem&placa=AAA111", { term: "", plate: "AAA111" })).toBe("desde=2026-12-01");
  });
});
