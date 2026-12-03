import { describe, expect, it } from "vitest";
import { TURN_STATUSES, type TurnStatus } from "../domain/turn-status";
import {
  availabilityLabel,
  capacityFit,
  countByStatus,
  DEFAULT_TURN_FILTER,
  editedFields,
  filterTurns,
  formatDayHeading,
  formatWeightTons,
  enturnStatusLabel,
  filterOwn,
  jornadaLabel,
  nextAction,
  nextActionLabel,
  remissionCheckState,
  statusMeta,
  summaryItems,
  TURN_FILTERS,
  counterItems,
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

describe("capacityFit", () => {
  it("says it fits when the capacity covers the weight", () => {
    expect(capacityFit(34, 20)).toEqual({ fits: true, text: "Cabe la carga" });
    expect(capacityFit(20, 20).fits).toBe(true);
  });

  it("says how many tons are missing", () => {
    expect(capacityFit(8, 9.5)).toEqual({ fits: false, text: "Falta 1,5 t" });
    expect(capacityFit(8.1, 8.3).text).toBe("Falta 0,2 t");
  });

  it("does not judge a request without weight", () => {
    expect(capacityFit(8, null)).toEqual({ fits: null, text: "Sin peso para comparar" });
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

describe("availabilityLabel", () => {
  it("is libre when nothing overlaps", () => {
    expect(availabilityLabel(null)).toEqual({ busy: false, text: "Libre" });
  });

  it("says until when the vehicle is busy", () => {
    expect(availabilityLabel(new Date("2026-11-27T20:00:00Z"))).toEqual({ busy: true, text: "Ocupado hasta 3:00 p. m." });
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

describe("jornadaLabel / enturnStatusLabel", () => {
  // 06:00 and 18:00 in Bogotá (UTC-5).
  const window = { opensAt: new Date("2026-11-27T11:00:00Z"), closesAt: new Date("2026-11-27T23:00:00Z") };

  it("says there is no jornada", () => {
    expect(jornadaLabel(null, null)).toBe("Sin jornada");
    expect(enturnStatusLabel(null, null)).toBe("Sin jornada");
  });

  it("shows the hours while open and when it opens while pending", () => {
    expect(jornadaLabel("open", window)).toBe("Abierta 06:00–18:00");
    expect(jornadaLabel("pending", window)).toBe("Abre 06:00");
    expect(jornadaLabel("closed", window)).toBe("Cerrada");
  });

  it("gives the enturn button a status only while it is disabled", () => {
    expect(enturnStatusLabel("open", window)).toBeNull();
    expect(enturnStatusLabel("pending", window)).toBe("Abre 06:00");
    expect(enturnStatusLabel("closed", window)).toBe("Cerrada");
  });
});

describe("counterItems", () => {
  it("lists the active view first, each status with its count, and all last", () => {
    const turns = [turn("pendiente"), turn("pendiente"), turn("asignado"), turn("en_camino"), turn("cumplido"), turn("no_cumplido")];
    expect(counterItems(turns)).toEqual([
      { key: "activas", label: "Activas", count: 4 },
      { key: "pendiente", label: "Pendientes", count: 2 },
      { key: "asignado", label: "Asignadas", count: 1 },
      { key: "en_camino", label: "En camino", count: 1 },
      { key: "cumplido", label: "Cumplidas", count: 1 },
      { key: "no_cumplido", label: "No cumplidas", count: 1 },
      { key: "todas", label: "Todas", count: 6 },
    ]);
  });

  it("starts on the active view", () => {
    expect(DEFAULT_TURN_FILTER).toBe("activas");
  });
});
