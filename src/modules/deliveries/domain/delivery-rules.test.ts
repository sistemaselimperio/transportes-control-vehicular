import { describe, expect, it } from "vitest";
import {
  ALERT_THRESHOLD_DAYS,
  computeClientAlerts,
  DELIVERY_SHIFTS,
  filterDeliveries,
  deliveryBlockLabel,
  groupByVehicleBlocks,
  pendingCount,
  selectPendingDeliveries,
  shiftLabel,
  isDeliveryShift,
  isSunday,
  sortDeliveries,
  summarizeByDestination,
  tonsFromKg,
  totalsOf,
  type DeliveryRow,
} from "./delivery-rules";

const row = (over: Partial<DeliveryRow>): DeliveryRow => ({
  id: 1,
  date: "2026-11-18",
  shift: "1er viaje",
  priority: "normal",
  clientId: 1,
  clientName: "Agro Ñandú",
  clientNit: "9001234567",
  locationId: null,
  locationName: null,
  destination: "Susa (Cundinamarca)",
  quantity: 10,
  weightKg: 500,
  status: "pendiente",
  plate: null,
  vehicleId: null,
  notes: null,
  ...over,
});

describe("tonsFromKg", () => {
  it("derives tons from the typed kilograms", () => {
    expect(tonsFromKg(1500)).toBe(1.5);
    expect(tonsFromKg(250)).toBe(0.25);
  });
});

describe("isSunday", () => {
  it("flags Sundays only", () => {
    expect(isSunday("2026-11-22")).toBe(true);
    expect(isSunday("2026-11-21")).toBe(false);
    expect(isSunday("2026-11-23")).toBe(false);
  });

  it("is false for anything that is not a date", () => {
    expect(isSunday("")).toBe(false);
    expect(isSunday("mañana")).toBe(false);
  });
});

describe("isDeliveryShift", () => {
  it("knows the three shifts", () => {
    expect(isDeliveryShift("2do viaje")).toBe(true);
    expect(isDeliveryShift("4to viaje")).toBe(false);
  });
});

describe("totalsOf", () => {
  it("adds bags and kilograms and derives the tons", () => {
    expect(totalsOf([row({ quantity: 10, weightKg: 500 }), row({ id: 2, quantity: 5, weightKg: 1000.5 })])).toEqual({
      count: 2,
      quantity: 15,
      weightKg: 1500.5,
      tons: 1.5005,
    });
  });

  it("is all zeros for no rows", () => {
    expect(totalsOf([])).toEqual({ count: 0, quantity: 0, weightKg: 0, tons: 0 });
  });
});

describe("sortDeliveries", () => {
  it("puts urgent first, then the oldest registered", () => {
    const sorted = sortDeliveries([
      row({ id: 3 }),
      row({ id: 2, priority: "urgente" }),
      row({ id: 1 }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual([2, 1, 3]);
  });
});

describe("shiftLabel", () => {
  it("maps each stored shift to its display label", () => {
    expect(DELIVERY_SHIFTS.map(shiftLabel)).toEqual(["Viaje 1", "Viaje 2", "Viaje 3"]);
  });
});

const TODAY = "2026-11-24";

describe("selectPendingDeliveries", () => {
  it("keeps every pending delivery of any date plus today's delivered ones", () => {
    const rows = [
      row({ id: 1, date: "2026-11-20", status: "pendiente" }),
      row({ id: 2, date: "2026-11-20", status: "entregado" }),
      row({ id: 3, date: TODAY, status: "pendiente" }),
      row({ id: 4, date: TODAY, status: "entregado" }),
      row({ id: 5, date: "2026-12-30", status: "pendiente" }),
      row({ id: 6, date: "2026-12-30", status: "entregado" }),
    ];
    expect(selectPendingDeliveries(rows, TODAY).map((r) => r.id)).toEqual([1, 3, 4, 5]);
  });

  it("is empty when nothing qualifies", () => {
    expect(selectPendingDeliveries([row({ date: "2026-11-01", status: "entregado" })], TODAY)).toEqual([]);
    expect(selectPendingDeliveries([], TODAY)).toEqual([]);
  });
});

describe("pendingCount", () => {
  it("counts only pending rows, so today's delivered ones do not add up", () => {
    const rows = selectPendingDeliveries(
      [
        row({ id: 1, date: "2026-11-20" }),
        row({ id: 2, date: TODAY, status: "entregado" }),
        row({ id: 3, date: "2026-11-30" }),
      ],
      TODAY,
    );
    expect(rows).toHaveLength(3);
    expect(pendingCount(rows)).toBe(2);
  });
});

describe("deliveryBlockLabel", () => {
  it("labels overdue, today and future blocks", () => {
    expect(deliveryBlockLabel("2026-11-22", "1er viaje", TODAY)).toBe("Atrasada · 22 nov · Viaje 1");
    expect(deliveryBlockLabel(TODAY, "2do viaje", TODAY)).toBe("Hoy · Viaje 2");
    expect(deliveryBlockLabel("2026-11-25", "3er viaje", TODAY)).toBe("25 nov · Viaje 3");
  });
});

describe("groupByVehicleBlocks", () => {
  it("groups by plate sorted, null plate last, totals over the rows given", () => {
    const groups = groupByVehicleBlocks(
      [
        row({ id: 1, plate: "ZZZ-999", quantity: 4, weightKg: 200 }),
        row({ id: 2, plate: null }),
        row({ id: 3, plate: "ABC-123" }),
        row({ id: 4, plate: "ABC-123", priority: "urgente" }),
      ],
      TODAY,
    );
    expect(groups.map((g) => g.plate)).toEqual(["ABC-123", "ZZZ-999", null]);
    expect(groups[0].totals).toMatchObject({ count: 2, quantity: 20 });
    expect(groups[1].totals).toMatchObject({ count: 1, quantity: 4, weightKg: 200 });
  });

  it("orders blocks by date then shift and flags the overdue ones", () => {
    const [group] = groupByVehicleBlocks(
      [
        row({ id: 1, plate: "ABC-123", date: "2026-11-26", shift: "1er viaje" }),
        row({ id: 2, plate: "ABC-123", date: TODAY, shift: "2do viaje" }),
        row({ id: 3, plate: "ABC-123", date: TODAY, shift: "1er viaje", status: "entregado" }),
        row({ id: 4, plate: "ABC-123", date: "2026-11-22", shift: "3er viaje" }),
        row({ id: 5, plate: "ABC-123", date: "2026-11-22", shift: "1er viaje" }),
        row({ id: 6, plate: "ABC-123", date: "2026-11-22", shift: "1er viaje", priority: "urgente" }),
      ],
      TODAY,
    );
    expect(group.blocks.map((b) => [b.date, b.shift, b.overdue])).toEqual([
      ["2026-11-22", "1er viaje", true],
      ["2026-11-22", "3er viaje", true],
      [TODAY, "1er viaje", false],
      [TODAY, "2do viaje", false],
      ["2026-11-26", "1er viaje", false],
    ]);
    expect(group.blocks[0].rows.map((r) => r.id)).toEqual([6, 5]);
    expect(group.blocks[0].totals.count).toBe(2);
  });

  it("never marks a delivered row's block as overdue and handles no rows", () => {
    const [group] = groupByVehicleBlocks([row({ plate: "A", date: "2026-11-01", status: "entregado" })], TODAY);
    expect(group.blocks[0].overdue).toBe(false);
    expect(groupByVehicleBlocks([], TODAY)).toEqual([]);
  });
});

describe("filterDeliveries", () => {
  const rows = [
    row({ id: 1, date: "2026-11-10", clientName: "Agro Ñandú", clientNit: "9001234567", destination: "Susa (Cundinamarca)", shift: "1er viaje", plate: "ABC123" }),
    row({ id: 2, date: "2026-11-15", clientName: "Lácteos Susa", clientNit: "800555111", destination: "Simijaca (Cundinamarca)", shift: "2do viaje", plate: "XYZ789" }),
    row({ id: 3, date: "2026-11-20", clientName: "Agro Ñandú", clientNit: "9001234567", destination: "Simijaca (Cundinamarca)", shift: "3er viaje" }),
  ];
  const none = { query: "", destination: null, shift: null, plate: null, from: null, to: null };

  it("keeps everything without filters", () => {
    expect(filterDeliveries(rows, none)).toHaveLength(3);
  });

  it("filters by client name or NIT", () => {
    expect(filterDeliveries(rows, { ...none, query: "nandu" }).map((r) => r.id)).toEqual([1, 3]);
    expect(filterDeliveries(rows, { ...none, query: "800555" }).map((r) => r.id)).toEqual([2]);
  });

  it("filters by destination and shift", () => {
    expect(filterDeliveries(rows, { ...none, destination: "Simijaca (Cundinamarca)" }).map((r) => r.id)).toEqual([2, 3]);
    expect(filterDeliveries(rows, { ...none, shift: "2do viaje" }).map((r) => r.id)).toEqual([2]);
  });

  it("filters by vehicle plate", () => {
    expect(filterDeliveries(rows, { ...none, plate: "ABC123" }).map((r) => r.id)).toEqual([1]);
    expect(filterDeliveries(rows, { ...none, plate: "XYZ789" }).map((r) => r.id)).toEqual([2]);
  });

  it("filters by an inclusive date range", () => {
    expect(filterDeliveries(rows, { ...none, from: "2026-11-15", to: "2026-11-20" }).map((r) => r.id)).toEqual([2, 3]);
    expect(filterDeliveries(rows, { ...none, from: "2026-11-16" }).map((r) => r.id)).toEqual([3]);
    expect(filterDeliveries(rows, { ...none, to: "2026-11-14" }).map((r) => r.id)).toEqual([1]);
  });
});

describe("summarizeByDestination", () => {
  it("groups by destination with count, bags, kilograms and tons, heaviest first", () => {
    const summary = summarizeByDestination([
      row({ id: 1, destination: "Susa", quantity: 10, weightKg: 500 }),
      row({ id: 2, destination: "Ubaté", quantity: 40, weightKg: 2000 }),
      row({ id: 3, destination: "Susa", quantity: 5, weightKg: 250 }),
    ]);
    expect(summary).toEqual([
      { destination: "Ubaté", count: 1, quantity: 40, weightKg: 2000, tons: 2 },
      { destination: "Susa", count: 2, quantity: 15, weightKg: 750, tons: 0.75 },
    ]);
  });
});

describe("computeClientAlerts", () => {
  const today = "2026-11-19";

  it("uses a fixed 13-day threshold", () => {
    expect(ALERT_THRESHOLD_DAYS).toBe(13);
  });

  it("alerts clients whose last delivery is 13 or more days old, most overdue first", () => {
    const alerts = computeClientAlerts(
      [
        { id: 1, name: "Reciente", nit: null, lastDeliveryDate: "2026-11-10" },
        { id: 2, name: "Justo", nit: null, lastDeliveryDate: "2026-11-06" },
        { id: 3, name: "Muy atrasado", nit: "123456", lastDeliveryDate: "2026-09-01" },
        { id: 4, name: "Atrasado", nit: null, lastDeliveryDate: "2026-10-20" },
      ],
      today,
    );
    expect(alerts.map((a) => [a.id, a.daysSince])).toEqual([
      [3, 79],
      [4, 30],
      [2, 13],
    ]);
  });

  it("does not alert 12 days", () => {
    expect(computeClientAlerts([{ id: 1, name: "A", nit: null, lastDeliveryDate: "2026-11-07" }], today)).toEqual([]);
  });

  it("does not alert clients without deliveries", () => {
    expect(computeClientAlerts([{ id: 1, name: "Nuevo", nit: null, lastDeliveryDate: null }], today)).toEqual([]);
  });

  it("does not alert a client whose last delivery is still ahead", () => {
    expect(computeClientAlerts([{ id: 1, name: "Futuro", nit: null, lastDeliveryDate: "2026-12-01" }], today)).toEqual([]);
  });

  it("breaks ties by name", () => {
    const alerts = computeClientAlerts(
      [
        { id: 1, name: "Zeta", nit: null, lastDeliveryDate: "2026-10-01" },
        { id: 2, name: "Alfa", nit: null, lastDeliveryDate: "2026-10-01" },
      ],
      today,
    );
    expect(alerts.map((a) => a.name)).toEqual(["Alfa", "Zeta"]);
  });
});
