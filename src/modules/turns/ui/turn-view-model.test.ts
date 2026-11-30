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
  hourLabel,
  remissionCheckState,
  statusMeta,
  summaryItems,
  TURN_FILTERS,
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

describe("hourLabel", () => {
  it("shows Sin hora when the request has no hour", () => {
    expect(hourLabel(null)).toBe("Sin hora");
  });

  it("formats the Bogota clock of the needed hour", () => {
    expect(hourLabel(new Date("2026-11-27T13:30:00Z"))).toBe("8:30 a. m.");
    expect(hourLabel(new Date("2026-11-27T22:05:00Z"))).toBe("5:05 p. m.");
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
