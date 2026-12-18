import { describe, expect, it } from "vitest";
import type { CompanyPointRow } from "../domain/company-point";
import type { StopRow } from "../domain/turn-stops";
import {
  draftFromReading,
  draftFromStop,
  duplicateRemission,
  newStopDraft,
  reorderDrafts,
  stopCaption,
  stopDraftProblem,
  toStopPayload,
  type CatalogClient,
  type StopDraft,
} from "./stop-draft";

const CLIENTS: CatalogClient[] = [
  {
    id: 3,
    name: "Agropecuaria El Rosal",
    locations: [
      { id: 9, clientId: 3, name: "Finca La Y", address: "Vereda Cucaita", mapsUrl: null, latitude: null, longitude: null },
      { id: 10, clientId: 3, name: "Finca El Alto", address: null, mapsUrl: null, latitude: null, longitude: null },
    ],
  },
  { id: 4, name: "Lácteos del Norte", locations: [] },
];

const point = (over: Partial<CompanyPointRow> & { key: string; label: string }): CompanyPointRow => ({
  id: null,
  puntoId: null,
  code: null,
  name: null,
  address: null,
  mapsUrl: null,
  latitude: null,
  longitude: null,
  own: false,
  isInternal: false,
  ...over,
});

const POINTS: CompanyPointRow[] = [
  point({ key: "punto:11111111-1111-4111-8111-111111111111", id: 4, puntoId: "11111111-1111-4111-8111-111111111111", code: "CUB", label: "CUB — Cucaita" }),
  point({ key: "punto:22222222-2222-4222-8222-222222222222", puntoId: "22222222-2222-4222-8222-222222222222", code: "ZIP", label: "ZIP — Zipaquirá" }),
  point({ key: "own:9", id: 9, code: "ALM", label: "ALM — Almacén", own: true }),
];

const draft = (key: string, over: Partial<StopDraft> = {}): StopDraft => ({ ...newStopDraft(key), weightKg: "4200", address: `Calle ${key}`, ...over });

describe("draftFromReading", () => {
  const reading = { remissionNumber: "CEM-320", clientName: "AGROPECUARIA EL ROSAL S.A.S.", address: "CR 9A 7 56\nChiquinquirá - Boyacá", weightKg: "4200" };

  it("keeps what the AI read and the file, and remembers the reading to mark later edits", () => {
    const d = draftFromReading("a", "turnos/2026/12/x.pdf", reading, CLIENTS, false);
    expect(d).toMatchObject({ key: "a", id: null, remissionNumber: "CEM-320", address: reading.address, weightKg: "4200", filePath: "turnos/2026/12/x.pdf", ai: reading });
  });
  it("preselects the client by the printed name, in code, only for a user that requires the catalog; the finca is left to pick", () => {
    expect(draftFromReading("a", null, reading, CLIENTS, true)).toMatchObject({ clientId: 3, clientLocationId: null });
    expect(draftFromReading("a", null, reading, CLIENTS, false)).toMatchObject({ clientId: null, clientLocationId: null });
    expect(draftFromReading("a", null, { ...reading, clientName: "Otra empresa" }, CLIENTS, true).clientId).toBeNull();
  });
});

describe("draftFromReading with company points", () => {
  const reading = { remissionNumber: "CUB-550", clientName: "", address: "", weightKg: "4200" };

  it("preselects the point whose code is the series of the remission number, only for a user that requires one", () => {
    expect(draftFromReading("a", null, reading, CLIENTS, false, { requirePoint: true, points: POINTS }).pointKey).toBe(POINTS[0].key);
    expect(draftFromReading("a", null, { ...reading, remissionNumber: "alm-3" }, CLIENTS, false, { requirePoint: true, points: POINTS }).pointKey).toBe("own:9");
    expect(draftFromReading("a", null, reading, CLIENTS, false, { requirePoint: false, points: POINTS }).pointKey).toBeNull();
    expect(draftFromReading("a", null, reading, CLIENTS, false).pointKey).toBeNull();
  });
  it("leaves the point to pick when no code matches", () => {
    expect(draftFromReading("a", null, { ...reading, remissionNumber: "CEM-1" }, CLIENTS, false, { requirePoint: true, points: POINTS }).pointKey).toBeNull();
  });
});

describe("draftFromStop", () => {
  const stop: StopRow = {
    id: 12,
    position: 2,
    status: "activa",
    remissionNumber: "CEM-2",
    destination: "Calle 2",
    mapsUrl: "https://maps.app.goo.gl/x",
    weightTons: 4.2,
    hasFile: true,
    location: null,
    point: null,
  };

  it("reads a saved stop into the fields of the form: weight in kg, the file kept as it is", () => {
    const d = draftFromStop("k", stop);
    expect(d).toMatchObject({ key: "k", id: 12, remissionNumber: "CEM-2", address: "Calle 2", mapsUrl: "https://maps.app.goo.gl/x", weightKg: "4200", cancelled: false, ai: null });
    expect(d.filePath).toBeUndefined();
  });
  it("carries the client and the finca of a stop linked to the catalog, and blanks for missing values", () => {
    const linked = { ...stop, destination: null, mapsUrl: null, weightTons: null, location: { clientId: 3, clientName: "x", locationId: 9, locationName: "y", address: null, mapsUrl: null, latitude: null, longitude: null } };
    expect(draftFromStop("k", linked)).toMatchObject({ address: "", mapsUrl: "", weightKg: "", clientId: 3, clientLocationId: 9 });
  });
});

describe("draftFromStop of a stop at a company point", () => {
  const atPoint: StopRow = {
    id: 12,
    position: 1,
    status: "activa",
    remissionNumber: "CUB-1",
    destination: null,
    mapsUrl: null,
    weightTons: 2,
    hasFile: false,
    location: null,
    point: { pointId: 4, label: "CUB — Cucaita", address: null, mapsUrl: null, latitude: null, longitude: null },
  };

  it("picks the point by its key in the list", () => {
    expect(draftFromStop("k", atPoint, POINTS).pointKey).toBe(POINTS[0].key);
    expect(draftFromStop("k", { ...atPoint, point: { ...atPoint.point!, pointId: 9 } }, POINTS).pointKey).toBe("own:9");
  });
  it("keeps a point that left the list (a punto switched off) by its row", () => {
    expect(draftFromStop("k", { ...atPoint, point: { ...atPoint.point!, pointId: 77 } }, POINTS).pointKey).toBe("row:77");
  });
  it("has no point on a stop without one", () => {
    expect(draftFromStop("k", { ...atPoint, point: null, destination: "Calle 1" }, POINTS).pointKey).toBeNull();
  });
});

describe("stopDraftProblem with the catalog", () => {
  const location = (id: number, mapsUrl: string | null) => ({ id, clientId: 3, name: `Finca ${id}`, address: null, mapsUrl, latitude: null, longitude: null });
  const clients = [{ id: 3, name: "Cliente", locations: [location(9, "https://maps.app.goo.gl/x"), location(10, null), location(11, "  ")] }];
  it("refuses a finca without a Google Maps link", () => {
    expect(stopDraftProblem(draft("a", { address: "", clientId: 3, clientLocationId: 10 }), true, false, clients)).toBe(
      'La finca "Finca 10" no tiene enlace de Google Maps. Agrégalo en Clientes antes de enturnar.',
    );
    expect(stopDraftProblem(draft("a", { address: "", clientId: 3, clientLocationId: 11 }), true, false, clients)).toMatch(/Google Maps/);
  });
  it("accepts a finca with a Google Maps link, with or without address", () => {
    expect(stopDraftProblem(draft("a", { address: "", clientId: 3, clientLocationId: 9 }), true, false, clients)).toBeNull();
  });
  it("leaves a finca it does not know to the server", () => {
    expect(stopDraftProblem(draft("a", { address: "", clientId: 3, clientLocationId: 77 }), true, false, clients)).toBeNull();
  });
});

describe("stopDraftProblem", () => {
  it("accepts a stop with an address and a weight when the catalog is not required", () => {
    expect(stopDraftProblem(draft("a"), false)).toBeNull();
  });
  it("wants a valid weight in kilograms", () => {
    expect(stopDraftProblem(draft("a", { weightKg: "" }), false)).toMatch(/peso/i);
    expect(stopDraftProblem(draft("a", { weightKg: "abc" }), false)).toMatch(/peso/i);
  });
  it("wants an address when there is no finca to link", () => {
    expect(stopDraftProblem(draft("a", { address: "  " }), false)).toMatch(/lugar/i);
  });
  it("wants client and finca for a user that requires the catalog, and then no address", () => {
    expect(stopDraftProblem(draft("a", { address: "" }), true)).toMatch(/cliente y la finca/i);
    expect(stopDraftProblem(draft("a", { address: "", clientId: 3 }), true)).toMatch(/cliente y la finca/i);
    expect(stopDraftProblem(draft("a", { address: "", clientId: 3, clientLocationId: 9 }), true)).toBeNull();
  });
  it("wants a point for a user that requires one, and then neither address nor finca", () => {
    expect(stopDraftProblem(draft("a"), false, true)).toMatch(/punto/i);
    expect(stopDraftProblem(draft("a", { address: "", pointKey: "own:9" }), false, true)).toBeNull();
    expect(stopDraftProblem(draft("a", { pointKey: "own:9", weightKg: "" }), false, true)).toMatch(/peso/i);
  });
  it("refuses a pasted link that is not from Google Maps, blank is fine", () => {
    expect(stopDraftProblem(draft("a", { mapsUrl: "https://example.com" }), false)).toMatch(/Google Maps/);
    expect(stopDraftProblem(draft("a", { mapsUrl: "https://maps.app.goo.gl/x" }), false)).toBeNull();
    expect(stopDraftProblem(draft("a", { mapsUrl: " " }), false)).toBeNull();
  });
});

describe("duplicateRemission", () => {
  it("names a number two active stops share, whatever the spelling", () => {
    const list = [draft("a", { remissionNumber: "CEM-1" }), draft("b", { remissionNumber: "cem - 1" }), draft("c", { remissionNumber: "CEM-2" })];
    expect(duplicateRemission(list)).toBe("CEM-1");
  });
  it("ignores blank numbers and cancelled stops", () => {
    const list = [draft("a"), draft("b"), draft("c", { remissionNumber: "CEM-1" }), draft("d", { remissionNumber: "CEM-1", cancelled: true })];
    expect(duplicateRemission(list)).toBeNull();
  });
});

describe("reorderDrafts", () => {
  const list = [draft("a"), draft("b"), draft("c"), draft("x", { cancelled: true })];
  const keys = (l: readonly StopDraft[]) => l.map((d) => d.key);

  it("moves a stop to where another one is", () => {
    expect(keys(reorderDrafts(list, "a", "c"))).toEqual(["b", "c", "a", "x"]);
    expect(keys(reorderDrafts(list, "c", "a"))).toEqual(["c", "a", "b", "x"]);
  });
  it("leaves the list alone for the same key, an unknown key or a cancelled stop", () => {
    expect(reorderDrafts(list, "a", "a")).toBe(list);
    expect(reorderDrafts(list, "a", "zzz")).toBe(list);
    expect(reorderDrafts(list, "x", "a")).toBe(list);
    expect(reorderDrafts(list, "a", "x")).toBe(list);
  });
});

describe("toStopPayload", () => {
  it("sends the fields the action takes; a saved stop keeps its file unless it changed", () => {
    const d = draft("a", { id: 5, remissionNumber: "CEM-1", mapsUrl: "https://maps.app.goo.gl/x", filePath: undefined, cancelled: true });
    expect(toStopPayload(d)).toEqual({
      id: 5,
      cancelled: true,
      remissionNumber: "CEM-1",
      destination: "Calle a",
      mapsUrl: "https://maps.app.goo.gl/x",
      weightKg: "4200",
      filePath: undefined,
      clientLocationId: null,
      companyPointId: null,
      puntoId: null,
    });
  });
  it("leaves the address out when linked to a finca and sends the new file", () => {
    const d = draft("a", { filePath: "turnos/2026/12/x.pdf", clientId: 3, clientLocationId: 9 });
    expect(toStopPayload(d)).toMatchObject({ id: null, cancelled: false, destination: "", filePath: "turnos/2026/12/x.pdf", clientLocationId: 9 });
  });
});

describe("toStopPayload with a company point", () => {
  it("sends the uuid of a public punto, with no address", () => {
    expect(toStopPayload(draft("a", { pointKey: POINTS[1].key }))).toMatchObject({ destination: "", clientLocationId: null, companyPointId: null, puntoId: "22222222-2222-4222-8222-222222222222" });
  });
  it("sends the id of an own point or of a row kept as it was", () => {
    expect(toStopPayload(draft("a", { pointKey: "own:9" }))).toMatchObject({ destination: "", companyPointId: 9, puntoId: null });
    expect(toStopPayload(draft("a", { pointKey: "row:77" }))).toMatchObject({ companyPointId: 77, puntoId: null });
  });
});

describe("stopCaption with a company point", () => {
  it("names the point, with the remission and the weight", () => {
    expect(stopCaption(draft("a", { pointKey: "own:9", remissionNumber: "ALM-1", weightKg: "1500" }), CLIENTS, POINTS)).toEqual({ title: "ALM — Almacén", detail: "ALM-1 · 1,5 t" });
  });
  it("copes with a point that left the list", () => {
    expect(stopCaption(draft("a", { pointKey: "row:77", weightKg: "" }), CLIENTS, POINTS)).toEqual({ title: "Punto de la empresa", detail: "" });
  });
});

describe("stopCaption", () => {
  it("names the client and finca of the catalog, with the weight", () => {
    expect(stopCaption(draft("a", { clientId: 3, clientLocationId: 9, weightKg: "4200" }), CLIENTS)).toEqual({ title: "Finca La Y", detail: "Agropecuaria El Rosal · 4,2 t" });
  });
  it("shows the first line of the address when there is no finca", () => {
    expect(stopCaption(draft("a", { address: "CR 9A 7 56\nChiquinquirá - Boyacá", weightKg: "1500", remissionNumber: "CEM-1" }), CLIENTS)).toEqual({ title: "CR 9A 7 56", detail: "CEM-1 · 1,5 t" });
  });
  it("copes with a finca that left the catalog and a missing weight", () => {
    expect(stopCaption(draft("a", { address: "", clientId: 3, clientLocationId: 77, weightKg: "" }), CLIENTS)).toEqual({ title: "Finca sin elegir", detail: "Agropecuaria El Rosal" });
  });
});
