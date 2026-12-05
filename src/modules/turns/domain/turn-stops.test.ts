import { describe, expect, it } from "vitest";
import type { StopPoint } from "./company-point";
import {
  activeStops,
  lugarSummary,
  MAX_STOPS,
  renumberStops,
  stopLabel,
  stopPlaceText,
  stopTitle,
  summarizeStops,
  totalWeightTons,
  type StopLocation,
  type StopRow,
} from "./turn-stops";

const LOCATION: StopLocation = {
  clientId: 3,
  clientName: "Agro El Rosal",
  locationId: 9,
  locationName: "Finca La Y",
  address: "Vereda Cucaita",
  mapsUrl: null,
  latitude: null,
  longitude: null,
};

const POINT: StopPoint = {
  pointId: 4,
  label: "CUB — Cucaita",
  address: "Km 3 vía Cucaita",
  mapsUrl: null,
  latitude: null,
  longitude: null,
};

const stop = (id: number, over: Partial<StopRow> = {}): StopRow => ({
  id,
  position: id,
  status: "activa",
  remissionNumber: null,
  destination: `Calle ${id}`,
  mapsUrl: null,
  weightTons: 2,
  hasFile: false,
  location: null,
  point: null,
  ...over,
});

describe("activeStops", () => {
  it("keeps the active stops in position order and drops the cancelled ones", () => {
    const stops = [stop(3, { position: 2 }), stop(1, { position: 1 }), stop(2, { position: 3, status: "cancelada" })];
    expect(activeStops(stops).map((s) => s.id)).toEqual([1, 3]);
  });
});

describe("totalWeightTons", () => {
  it("sums the active stops only, rounded to three decimals", () => {
    const stops = [stop(1, { weightTons: 1.1 }), stop(2, { weightTons: 2.2 }), stop(3, { weightTons: 9, status: "cancelada" })];
    expect(totalWeightTons(stops)).toBe(3.3);
  });
  it("ignores stops without weight and is null when no active stop has one", () => {
    expect(totalWeightTons([stop(1, { weightTons: null }), stop(2, { weightTons: 4 })])).toBe(4);
    expect(totalWeightTons([stop(1, { weightTons: null })])).toBeNull();
    expect(totalWeightTons([])).toBeNull();
  });
});

describe("stop texts", () => {
  it("uses the address when there is no finca", () => {
    expect(stopPlaceText(stop(1))).toBe("Calle 1");
    expect(stopLabel(stop(1))).toBe("Calle 1");
    expect(stopTitle(stop(1))).toBe("Calle 1");
  });
  it("names the finca, with the client in the title, when linked to the catalog", () => {
    const linked = stop(1, { destination: null, location: LOCATION });
    expect(stopLabel(linked)).toBe("Finca La Y");
    expect(stopTitle(linked)).toBe("Agro El Rosal · Finca La Y");
    expect(stopPlaceText(linked)).toBe("Vereda Cucaita");
  });
  it("falls back to the finca name when it has no address, and to blank when nothing is known", () => {
    expect(stopPlaceText(stop(1, { destination: null, location: { ...LOCATION, address: " " } }))).toBe("Finca La Y");
    expect(stopPlaceText(stop(1, { destination: null }))).toBe("");
  });
});

describe("stop texts of a company point", () => {
  const atPoint = stop(1, { destination: null, point: POINT });
  it("names the point by its label, in the table and in the title", () => {
    expect(stopLabel(atPoint)).toBe("CUB — Cucaita");
    expect(stopTitle(atPoint)).toBe("CUB — Cucaita");
  });
  it("places it by its address, or by its label when it has none", () => {
    expect(stopPlaceText(atPoint)).toBe("Km 3 vía Cucaita");
    expect(stopPlaceText(stop(1, { destination: null, point: { ...POINT, address: " " } }))).toBe("CUB — Cucaita");
    expect(stopPlaceText(stop(1, { destination: null, point: { ...POINT, address: null } }))).toBe("CUB — Cucaita");
  });
  it("shows the point in the lugar summary", () => {
    expect(lugarSummary([atPoint, stop(2)])).toEqual({ primary: "1. CUB — Cucaita", secondary: "Km 3 vía Cucaita", extra: 1, extraLabel: "+1 parada" });
  });
});

describe("summarizeStops", () => {
  it("summarizes the first active stop and the total of the active ones", () => {
    const stops = [
      stop(1, { status: "cancelada", remissionNumber: "CEM-1" }),
      stop(2, { position: 1, remissionNumber: "CEM-2", weightTons: 3, hasFile: true }),
      stop(3, { position: 2, remissionNumber: "CEM-3", weightTons: 4.5 }),
    ];
    expect(summarizeStops(stops)).toEqual({ destination: "Calle 2", remissionNumber: "CEM-2", weightTons: 7.5, hasFile: true });
  });
  it("has no file when no active stop has one", () => {
    expect(summarizeStops([stop(1), stop(2, { status: "cancelada", hasFile: true })]).hasFile).toBe(false);
  });
  it("is empty for a request without stops", () => {
    expect(summarizeStops([])).toEqual({ destination: "", remissionNumber: null, weightTons: null, hasFile: false });
  });
});

describe("lugarSummary", () => {
  it("shows the first active stop numbered and how many more there are", () => {
    const stops = [stop(1, { destination: null, location: LOCATION }), stop(2), stop(3), stop(4, { status: "cancelada" })];
    expect(lugarSummary(stops)).toEqual({ primary: "1. Finca La Y", secondary: null, extra: 2, extraLabel: "+2 paradas" });
  });
  it("uses the singular and no extra for one stop", () => {
    expect(lugarSummary([stop(1), stop(2)]).extraLabel).toBe("+1 parada");
    expect(lugarSummary([stop(1)])).toEqual({ primary: "1. Calle 1", secondary: null, extra: 0, extraLabel: null });
  });
  it("is blank without active stops", () => {
    expect(lugarSummary([stop(1, { status: "cancelada" })])).toEqual({ primary: "", secondary: null, extra: 0, extraLabel: null });
  });
});

describe("renumberStops", () => {
  it("gives the active stops 1..k in the given order and the cancelled ones the numbers after, keeping their order", () => {
    const result = renumberStops([
      { id: "a", status: "cancelada" },
      { id: "b", status: "activa" },
      { id: "c", status: "cancelada" },
      { id: "d", status: "activa" },
    ]);
    expect(result.map((s) => [s.id, s.position])).toEqual([
      ["b", 1],
      ["d", 2],
      ["a", 3],
      ["c", 4],
    ]);
  });
});

describe("MAX_STOPS", () => {
  it("fits the waypoints a Google Maps route accepts", () => {
    expect(MAX_STOPS).toBe(9);
  });
});
