import { describe, expect, it } from "vitest";
import type { VehicleOption } from "../domain/assignment-suggestions";
import type { StopPoint } from "../domain/company-point";
import { TURN_STATUSES, type TurnStatus } from "../domain/turn-status";
import {
  countByStatus,
  DEFAULT_TURN_FILTER,
  editedFields,
  filterTurns,
  formatDayHeading,
  formatWeightTons,
  filterOwn,
  matchesPlate,
  nextAction,
  nextActionLabel,
  remissionCheckState,
  remissionTakenMessage,
  statusMeta,
  summaryItems,
  TURN_FILTERS,
  vehicleStatusText,
  counterItems,
  ALL_PLACES,
  filterByPlace,
  placeGroups,
  cityOf,
  rangeLabel,
  jornadaSummary,
  originLabel,
  originCounts,
  originSummaryText,
  enturnOptionLabel,
  tomorrowStripText,
  filterByWeight,
  parseTonsBound,
} from "./turn-view-model";

const turn = (status: TurnStatus) => ({ status });

describe("statusMeta", () => {
  it("gives every status a label, a tone and an icon", () => {
    for (const status of TURN_STATUSES) {
      const meta = statusMeta(status);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.tone).toBeTruthy();
      expect(meta.icon).toBeTruthy();
    }
  });

  it("maps the tones the screen relies on", () => {
    expect(statusMeta("pendiente")).toMatchObject({ label: "Pendiente", tone: "warning" });
    expect(statusMeta("asignado").tone).toBe("info");
    expect(statusMeta("en_camino")).toMatchObject({ label: "En camino", tone: "progress" });
    expect(statusMeta("cumplido").tone).toBe("success");
    expect(statusMeta("no_cumplido").tone).toBe("danger");
    expect(statusMeta("cancelado").tone).toBe("muted");
  });
});

describe("countByStatus / summaryItems", () => {
  const turns = [turn("pendiente"), turn("pendiente"), turn("asignado"), turn("en_camino"), turn("cumplido"), turn("no_cumplido"), turn("no_cumplido"), turn("cancelado")];

  it("counts every status, zero included", () => {
    const counts = countByStatus([turn("cumplido")]);
    expect(counts.cumplido).toBe(1);
    expect(counts.pendiente).toBe(0);
    expect(Object.keys(counts).sort()).toEqual([...TURN_STATUSES].sort());
  });

  it("lists the five working statuses in order with plural labels", () => {
    expect(summaryItems(turns)).toEqual([
      { status: "pendiente", label: "Pendientes", count: 2 },
      { status: "asignado", label: "Asignadas", count: 1 },
      { status: "en_camino", label: "En camino", count: 1 },
      { status: "cumplido", label: "Cumplidas", count: 1 },
      { status: "no_cumplido", label: "No cumplidas", count: 2 },
    ]);
  });
});

describe("filterTurns", () => {
  const turns = [turn("pendiente"), turn("asignado"), turn("en_camino"), turn("cumplido"), turn("no_cumplido"), turn("cancelado")];

  it("defaults to the active requests", () => {
    expect(DEFAULT_TURN_FILTER).toBe("activas");
    expect(filterTurns(turns, "activas").map((t) => t.status)).toEqual(["pendiente", "asignado", "en_camino"]);
  });

  it("keeps everything on todas", () => {
    expect(filterTurns(turns, "todas")).toHaveLength(6);
  });

  it("keeps one status on a status filter", () => {
    expect(filterTurns(turns, "cumplido").map((t) => t.status)).toEqual(["cumplido"]);
  });

  it("offers a label for every filter", () => {
    for (const filter of TURN_FILTERS) expect(filter.label.length).toBeGreaterThan(0);
    expect(TURN_FILTERS.map((f) => f.key)[0]).toBe("activas");
  });
});

describe("vehicleStatusText", () => {
  const option = (over: Partial<VehicleOption>): VehicleOption => ({
    vehicleId: 1,
    plate: "TRN084",
    capacity: 30,
    load: 27,
    available: 3,
    usedRatio: 0.9,
    exceeded: false,
    state: "fits",
    missing: 0,
    remaining: 0,
    ...over,
  });

  it("tells what is left of the capacity when the request fits", () => {
    expect(vehicleStatusText(option({}))).toEqual({ summary: "Disponible 3 t de 30 t", reason: null });
  });
  it("adds how many tons are missing when it does not fit", () => {
    expect(vehicleStatusText(option({ state: "short", missing: 2 }))).toEqual({ summary: "Disponible 3 t de 30 t", reason: "Faltan 2 t" });
  });
  it("says there is no capacity registered", () => {
    expect(vehicleStatusText(option({ capacity: null, available: null, state: "no_capacity", usedRatio: 0, remaining: null }))).toEqual({
      summary: "Sin capacidad registrada",
      reason: null,
    });
  });
  it("shows an exceeded vehicle by its load, not as negative tons", () => {
    const text = vehicleStatusText(option({ capacity: 20, load: 27, available: -7, exceeded: true, state: "short", missing: 9, usedRatio: 1.35 }));
    expect(text).toEqual({ summary: "Excedido: 27 t de 20 t", reason: "Faltan 9 t" });
  });
});

describe("matchesPlate", () => {
  it("keeps everything when nothing was typed", () => {
    expect(matchesPlate("TRN084", "")).toBe(true);
    expect(matchesPlate("TRN084", "  ")).toBe(true);
  });
  it("ignores case, spaces and dashes on both sides", () => {
    expect(matchesPlate("TRN084", "trn-084")).toBe(true);
    expect(matchesPlate("TRN-084", "n 08")).toBe(true);
  });
  it("matches any part of the plate", () => {
    expect(matchesPlate("TRN084", "084")).toBe(true);
    expect(matchesPlate("TRN084", "xyz")).toBe(false);
  });
});

describe("formatDayHeading", () => {
  it("writes the weekday, the day and the month of an ISO date", () => {
    const text = formatDayHeading("2026-11-30");
    expect(text.toLowerCase()).toContain("lunes");
    expect(text).toContain("30");
    expect(text.toLowerCase()).toContain("noviembre");
  });

  it("falls back to the raw text when the date is not valid", () => {
    expect(formatDayHeading("nope")).toBe("nope");
  });
});

describe("formatWeightTons", () => {
  it("shows the typed kilograms as tons without trailing zeros, so 5 t never reads as five thousand", () => {
    expect(formatWeightTons("5000")).toBe("5 t");
    expect(formatWeightTons("4,200.00")).toBe("4,2 t");
    expect(formatWeightTons("12500")).toBe("12,5 t");
    expect(formatWeightTons("750")).toBe("0,75 t");
    expect(formatWeightTons("1234")).toBe("1,234 t");
  });

  it("is null when the text is blank or not a valid weight", () => {
    expect(formatWeightTons("")).toBeNull();
    expect(formatWeightTons("abc")).toBeNull();
    expect(formatWeightTons("0")).toBeNull();
  });
});

describe("editedFields", () => {
  const ai = { remissionNumber: "CEM-320", address: "Calle 1", weightKg: "5000" };

  it("marks nothing when there is no AI reading", () => {
    expect(editedFields(null, ai)).toEqual({ remissionNumber: false, address: false, weightKg: false });
  });

  it("marks only the AI-filled values the user changed", () => {
    expect(editedFields(ai, { ...ai, address: "Calle 2" })).toEqual({ remissionNumber: false, address: true, weightKg: false });
    expect(editedFields(ai, { ...ai, weightKg: "4500" }).weightKg).toBe(true);
  });

  it("ignores surrounding whitespace and values that the AI left blank", () => {
    expect(editedFields(ai, { ...ai, address: "  Calle 1 " }).address).toBe(false);
    expect(editedFields({ ...ai, address: "" }, { ...ai, address: "Calle 9" }).address).toBe(false);
  });
});

describe("remissionTakenMessage", () => {
  it("names the remission and why it is blocked", () => {
    expect(remissionTakenMessage("CEM-320")).toBe("La remisión CEM-320 ya se encuentra registrada en otra solicitud activa.");
  });
});

describe("remissionCheckState", () => {
  const base = { value: "CEM-320", checking: false, taken: null, checkedNumber: null };

  it("is idle without a number", () => {
    expect(remissionCheckState({ ...base, value: "  " })).toBe("idle");
  });

  it("reports checking, taken and available", () => {
    expect(remissionCheckState({ ...base, checking: true })).toBe("checking");
    expect(remissionCheckState({ ...base, taken: "CEM-320" })).toBe("taken");
    expect(remissionCheckState({ ...base, checkedNumber: "CEM-320" })).toBe("available");
  });

  it("stays idle until this exact number was checked", () => {
    expect(remissionCheckState(base)).toBe("idle");
    expect(remissionCheckState({ ...base, checkedNumber: "CEM-1" })).toBe("idle");
  });
});

describe("filterOwn", () => {
  const rows = [
    { id: 1, isOwn: true },
    { id: 2, isOwn: false },
    { id: 3, isOwn: true },
  ];

  it("keeps every request while the switch is off", () => {
    expect(filterOwn(rows, false).map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("keeps only her own requests while the switch is on, in order", () => {
    expect(filterOwn(rows, true).map((r) => r.id)).toEqual([1, 3]);
  });
});

describe("nextAction", () => {
  const admin = { canAssign: true, canDepart: true, canArrive: true };

  it("asks the admin to assign a pending request", () => {
    expect(nextAction({ status: "pendiente", ...admin })).toBe("assign");
    expect(nextActionLabel("assign")).toBe("Asignar");
  });

  it("asks for Salió on an assigned request and Llegó on one on the road", () => {
    expect(nextAction({ status: "asignado", ...admin })).toBe("depart");
    expect(nextActionLabel("depart")).toBe("Salió");
    expect(nextAction({ status: "en_camino", ...admin })).toBe("arrive");
    expect(nextActionLabel("arrive")).toBe("Llegó");
  });

  it("has no next step for finished requests", () => {
    for (const status of ["cumplido", "no_cumplido", "cancelado"] as const) {
      expect(nextAction({ status, canAssign: false, canDepart: false, canArrive: false })).toBeNull();
    }
  });

  it("has no next step for someone who may not manage the trip", () => {
    const none = { canAssign: false, canDepart: false, canArrive: false };
    expect(nextAction({ status: "pendiente", ...none })).toBeNull();
    expect(nextAction({ status: "asignado", ...none })).toBeNull();
    expect(nextAction({ status: "en_camino", ...none })).toBeNull();
  });
});

describe("counterItems", () => {
  it("lists the active view, the pending and assigned counts, and all; the trip steps are hidden", () => {
    const turns = [turn("pendiente"), turn("pendiente"), turn("asignado"), turn("en_camino"), turn("cumplido"), turn("no_cumplido")];
    expect(counterItems(turns)).toEqual([
      { key: "activas", label: "Activas", count: 4 },
      { key: "pendiente", label: "Pendientes", count: 2 },
      { key: "asignado", label: "Asignadas", count: 1 },
      { key: "todas", label: "Todas", count: 6 },
    ]);
  });

  it("starts on the active view", () => {
    expect(DEFAULT_TURN_FILTER).toBe("activas");
  });
});

describe("cityOf", () => {
  it("reads the city of the last line, before the department", () => {
    expect(cityOf("CR 9A 7 56\nChiquinquirá - Boyacá")).toBe("Chiquinquirá");
    expect(cityOf("VDA QUEBRADITAS\r\nSaboyá - Boyacá")).toBe("Saboyá");
  });

  it("is null when the place has no city line", () => {
    expect(cityOf("CR 7 14B 05")).toBeNull();
    expect(cityOf("CR 7 14B 05")).toBeNull();
  });
});

/** A request whose first stop is at `destination`, plus optional further stops at the other places. */
const at = (destination: string, ...more: string[]) => ({
  destination,
  stops: [destination, ...more].map((place, i) => ({ position: i + 1, status: "activa" as const, destination: place, location: null, point: null })),
});

describe("placeGroups", () => {
  it("groups the places by city, sorted, with the places without a city last", () => {
    const turns = [
      at("CR 5 4 27\nChiquinquirá - Boyacá"),
      at("CR 7 14B 05"),
      at("VDA JUNCAL\nSimijaca - Cundinamarca"),
      at("CR 9A 7 56\nChiquinquirá - Boyacá"),
      at("cr 5 4 27\nchiquinquirá - boyacá"),
    ];
    expect(placeGroups(turns)).toEqual([
      {
        city: "Chiquinquirá",
        value: "ciudad:chiquinquira",
        places: [
          { label: "CR 5 4 27", value: "lugar:cr 5 4 27 chiquinquira - boyaca" },
          { label: "CR 9A 7 56", value: "lugar:cr 9a 7 56 chiquinquira - boyaca" },
        ],
      },
      { city: "Simijaca", value: "ciudad:simijaca", places: [{ label: "VDA JUNCAL", value: "lugar:vda juncal simijaca - cundinamarca" }] },
      { city: "Sin ciudad", value: "ciudad:", places: [{ label: "CR 7 14B 05", value: "lugar:cr 7 14b 05" }] },
    ]);
  });
});

describe("filterByPlace", () => {
  const turns = [
    at("CR 5 4 27\nChiquinquirá - Boyacá"),
    at("CR 9A 7 56\nChiquinquirá - Boyacá"),
    at("VDA JUNCAL\nSimijaca - Cundinamarca"),
    at("CR 7 14B 05"),
  ];

  it("keeps every request for all places", () => {
    expect(filterByPlace(turns, ALL_PLACES)).toHaveLength(4);
  });

  it("keeps a whole city", () => {
    expect(filterByPlace(turns, "ciudad:chiquinquira")).toEqual([turns[0], turns[1]]);
    expect(filterByPlace(turns, "ciudad:")).toEqual([turns[3]]);
  });

  it("keeps one place, ignoring case, accents and spaces", () => {
    expect(filterByPlace(turns, "lugar:cr 5 4 27 chiquinquira - boyaca")).toEqual([turns[0]]);
  });

  it("matches a request by any of its stops, not only the first", () => {
    const multi = at("CR 7 14B 05", "VDA JUNCAL\nSimijaca - Cundinamarca");
    expect(filterByPlace([multi, turns[0]], "ciudad:simijaca")).toEqual([multi]);
    expect(filterByPlace([multi, turns[0]], "lugar:vda juncal simijaca - cundinamarca")).toEqual([multi]);
  });

  it("ignores cancelled stops and matches a stop linked to a finca by its address", () => {
    const cancelled = {
      destination: "CR 7 14B 05",
      stops: [
        { position: 1, status: "cancelada" as const, destination: "VDA JUNCAL\nSimijaca - Cundinamarca", location: null, point: null },
        { position: 2, status: "activa" as const, destination: "CR 7 14B 05", location: null, point: null },
      ],
    };
    expect(filterByPlace([cancelled], "ciudad:simijaca")).toEqual([]);
    const location = { clientId: 1, clientName: "C", locationId: 2, locationName: "Finca Y", address: "Vereda X\nSaboyá - Boyacá", mapsUrl: null, latitude: null, longitude: null };
    const linked = { destination: "Vereda X\nSaboyá - Boyacá", stops: [{ position: 1, status: "activa" as const, destination: null, location, point: null }] };
    expect(filterByPlace([linked], "ciudad:saboya")).toEqual([linked]);
  });
});

describe("place filter with company points", () => {
  const point: StopPoint = { pointId: 4, label: "CUB — Cucaita", address: "Km 3 vía Cucaita\nCucaita - Boyacá", mapsUrl: null, latitude: null, longitude: null };
  const atPoint = (over: Partial<StopPoint> = {}) => ({
    destination: "Km 3 vía Cucaita\nCucaita - Boyacá",
    stops: [{ position: 1, status: "activa" as const, destination: null, location: null, point: { ...point, ...over } }],
  });

  it("lists a point by its label, under the city of its address", () => {
    expect(placeGroups([atPoint(), at("CR 5 4 27\nChiquinquirá - Boyacá")])).toEqual([
      { city: "Chiquinquirá", value: "ciudad:chiquinquira", places: [{ label: "CR 5 4 27", value: "lugar:cr 5 4 27 chiquinquira - boyaca" }] },
      { city: "Cucaita", value: "ciudad:cucaita", places: [{ label: "CUB — Cucaita", value: "lugar:cub — cucaita" }] },
    ]);
  });

  it("takes the town from the point label when its address names none", () => {
    expect(placeGroups([atPoint({ address: null })])).toEqual([{ city: "Cucaita", value: "ciudad:cucaita", places: [{ label: "CUB — Cucaita", value: "lugar:cub — cucaita" }] }]);
  });

  it("finds the town named in a one-line address", () => {
    expect(placeGroups([at("Vereda Firita, Ráquira, Boyacá"), at("GUASCA")]).map((g) => g.city)).toEqual(["Guasca", "Ráquira"]);
  });

  it("keeps the requests with a stop at the point or in its city", () => {
    const other = at("CR 7 14B 05");
    expect(filterByPlace([atPoint(), other], "lugar:cub — cucaita")).toEqual([atPoint()]);
    expect(filterByPlace([atPoint(), other], "ciudad:cucaita")).toEqual([atPoint()]);
  });
});

describe("rangeLabel", () => {
  it("names today, one day or the two ends", () => {
    expect(rangeLabel({ from: "2026-12-04", to: "2026-12-04" }, "2026-12-04")).toBe("Hoy");
    expect(rangeLabel({ from: "2026-12-02", to: "2026-12-02" }, "2026-12-04")).toBe("2 dic");
    expect(rangeLabel({ from: "2026-11-28", to: "2026-12-04" }, "2026-12-04")).toBe("28 nov – 4 dic");
  });
});

describe("jornadaSummary", () => {
  // Same day 06:00 - 18:00 Bogotá (UTC-5) on 2026-11-27; the anticipada window is the evening before, 07:00 - 17:00.
  const windows = {
    opensAt: new Date("2026-11-27T11:00:00Z"),
    closesAt: new Date("2026-11-27T23:00:00Z"),
    dayWindowEnabled: true,
    earlyOpensAt: new Date("2026-11-26T12:00:00Z"),
    earlyClosesAt: new Date("2026-11-26T22:00:00Z"),
  };
  const EARLY_OPEN = new Date("2026-11-26T15:00:00Z");
  const BETWEEN = new Date("2026-11-27T04:00:00Z");
  const DAY_OPEN = new Date("2026-11-27T15:00:00Z");
  const AFTER = new Date("2026-11-28T01:00:00Z");

  it("says the anticipada window is open, until when", () => {
    expect(jornadaSummary(windows, EARLY_OPEN, "Mañana")).toEqual({
      tone: "open",
      title: "Abierta",
      detail: "Mañana",
      lines: ["Anticipada abierta hasta 17:00", "Del día: abre a las 06:00"],
    });
  });

  it("says the same-day window is open, until when", () => {
    expect(jornadaSummary(windows, DAY_OPEN, "Hoy")).toEqual({
      tone: "open",
      title: "Abierta",
      detail: "Hoy",
      lines: ["Anticipada: cerrada (07:00 – 17:00)", "Del día abierta hasta 18:00"],
    });
  });

  it("waits for the next window between the two", () => {
    expect(jornadaSummary(windows, BETWEEN, "Hoy")).toMatchObject({ tone: "pending", title: "Por abrir" });
  });

  it("is closed once both are over", () => {
    expect(jornadaSummary(windows, AFTER, "Hoy")).toEqual({
      tone: "closed",
      title: "Cerrada",
      detail: "Hoy",
      lines: ["Anticipada: cerrada (07:00 – 17:00)", "Del día: cerrada (06:00 – 18:00)"],
    });
  });

  it("says the same-day window is off", () => {
    expect(jornadaSummary({ ...windows, dayWindowEnabled: false }, EARLY_OPEN, "Mañana").lines).toEqual(["Anticipada abierta hasta 17:00", "Del día: desactivada"]);
    expect(jornadaSummary({ ...windows, dayWindowEnabled: false }, DAY_OPEN, "Hoy")).toMatchObject({ tone: "closed", title: "Cerrada" });
  });

  it("says there is no schedule yet when there is no jornada", () => {
    expect(jornadaSummary(null, DAY_OPEN, "Hoy")).toEqual({ tone: "none", title: "Sin jornada", detail: "Hoy · sin horario definido", lines: [] });
  });
});

describe("originLabel / originCounts", () => {
  it("names the two origins", () => {
    expect(originLabel("anticipada")).toBe("Anticipada");
    expect(originLabel("del_dia")).toBe("Del día");
  });

  it("counts the requests of each origin", () => {
    const turns = [{ origin: "anticipada" as const }, { origin: "del_dia" as const }, { origin: "anticipada" as const }];
    expect(originCounts(turns)).toEqual({ anticipada: 2, del_dia: 1 });
    expect(originSummaryText(originCounts(turns))).toBe("2 anticipadas / 1 del día");
    expect(originSummaryText(originCounts([{ origin: "anticipada" as const }]))).toBe("1 anticipada / 0 del día");
  });
});

describe("enturnOptionLabel", () => {
  const TODAY = "2026-12-11";
  it("calls the next day Mañana and today Hoy", () => {
    expect(enturnOptionLabel({ date: "2026-12-12", kind: "next", origin: "anticipada" }, TODAY)).toBe("Mañana (anticipado)");
    expect(enturnOptionLabel({ date: TODAY, kind: "today", origin: "del_dia" }, TODAY)).toBe("Hoy");
  });
  it("names the weekday when the next jornada is not tomorrow (Saturday to Monday)", () => {
    expect(enturnOptionLabel({ date: "2026-12-14", kind: "next", origin: "anticipada" }, "2026-12-12")).toBe("Lunes 14 dic (anticipado)");
  });
  it("shows the date of any other jornada", () => {
    expect(enturnOptionLabel({ date: "2026-12-09", kind: "other", origin: "del_dia" }, TODAY)).toBe("Miércoles 9 dic");
  });
});

describe("tomorrowStripText", () => {
  it("reads the count of the next jornada's anticipadas", () => {
    expect(tomorrowStripText({ date: "2026-12-12", count: 3 }, "2026-12-11")).toBe("Mañana: 3 anticipadas");
    expect(tomorrowStripText({ date: "2026-12-12", count: 1 }, "2026-12-11")).toBe("Mañana: 1 anticipada");
    expect(tomorrowStripText({ date: "2026-12-12", count: 0 }, "2026-12-11")).toBe("Mañana: sin anticipadas");
    expect(tomorrowStripText({ date: "2026-12-14", count: 2 }, "2026-12-12")).toBe("Lunes 14 dic: 2 anticipadas");
  });
});

describe("parseTonsBound", () => {
  it("reads tons with a comma or a dot; empty or invalid is no bound", () => {
    expect(parseTonsBound("4,5")).toBe(4.5);
    expect(parseTonsBound(" 10 ")).toBe(10);
    expect(parseTonsBound("")).toBeNull();
    expect(parseTonsBound("abc")).toBeNull();
    expect(parseTonsBound("-2")).toBeNull();
  });
});

describe("filterByWeight", () => {
  const turns = [{ weightTons: 3 }, { weightTons: 8 }, { weightTons: 15 }, { weightTons: null }];

  it("keeps every request without bounds", () => {
    expect(filterByWeight(turns, { min: null, max: null })).toHaveLength(4);
  });

  it("keeps the requests between the bounds, both included", () => {
    expect(filterByWeight(turns, { min: 3, max: 8 })).toEqual([turns[0], turns[1]]);
    expect(filterByWeight(turns, { min: 8, max: null })).toEqual([turns[1], turns[2]]);
    expect(filterByWeight(turns, { min: null, max: 8 })).toEqual([turns[0], turns[1]]);
  });

  it("drops the requests without a weight once a bound is set", () => {
    expect(filterByWeight(turns, { min: 0, max: null })).not.toContain(turns[3]);
  });
});
