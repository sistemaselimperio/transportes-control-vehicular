import { describe, expect, it } from "vitest";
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
    });
  });
  it("leaves the address out when linked to a finca and sends the new file", () => {
    const d = draft("a", { filePath: "turnos/2026/12/x.pdf", clientId: 3, clientLocationId: 9 });
    expect(toStopPayload(d)).toMatchObject({ id: null, cancelled: false, destination: "", filePath: "turnos/2026/12/x.pdf", clientLocationId: 9 });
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
