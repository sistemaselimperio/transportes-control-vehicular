import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { assertSchedulable } from "../domain/load-schedule";
import { TurnError } from "../domain/turn-error";
import { createLoadScheduleCommands, type LoadSchedulePorts, type ScheduleRecord, type ScheduleVehicle } from "./load-schedule-commands";
import type { ScheduleInput } from "./load-schedule-schemas";

const NOW = new Date("2026-12-30T15:00:00Z");
const admin = { userId: "leidy", access: "admin" as const };
const proposer = { userId: "esperanza", access: "proposer" as const };

const vehicles: ScheduleVehicle[] = [
  { id: 1, plate: "GZZ184", status: "ACTIVE", capacity: 8 },
  { id: 2, plate: "TRN084", status: "ACTIVE", capacity: 10 },
  { id: 3, plate: "NOCAP1", status: "ACTIVE", capacity: null },
  { id: 4, plate: "SOLD01", status: "SOLD", capacity: 20 },
];

const input = (over: Partial<ScheduleInput> = {}): ScheduleInput => ({ date: "2026-12-30", vehicleId: 1, supplier: "Finca", destinations: "La Y", weightTons: 8, ...over });

const record = (over: Partial<ScheduleRecord> = {}): ScheduleRecord => ({
  id: 1,
  date: "2026-12-30",
  vehicleId: 1,
  plate: "GZZ184",
  proposedVehicleId: 1,
  proposedPlate: "GZZ184",
  supplier: "Finca",
  destinations: "La Y",
  weightTons: 8,
  status: "por_confirmar",
  version: 1,
  ...over,
});

/** In-memory ports that guard writes like the database ones: expected status and version, capacity re-checked. */
function fake(initial: ScheduleRecord[] = [], fleet: ScheduleVehicle[] = vehicles) {
  const rows = new Map(initial.map((r) => [r.id, r]));
  const writes: unknown[] = [];
  const guardVehicle = (guard: { vehicleId: number; weightTons: number } | null) => {
    if (guard) assertSchedulable(fleet.find((v) => v.id === guard.vehicleId), guard.weightTons);
  };
  const matches = (id: number, expected: { status: string; version: number }) => {
    const row = rows.get(id);
    return row && row.status === expected.status && row.version === expected.version ? row : null;
  };
  const ports: LoadSchedulePorts = {
    find: async (id) => rows.get(id) ?? null,
    findVehicle: async (id) => fleet.find((v) => v.id === id) ?? null,
    async insert(row, guard) {
      guardVehicle(guard);
      writes.push({ row, guard });
      rows.set(rows.size + 1, { ...record(), ...row, id: rows.size + 1, version: 1 });
    },
    async update(id, expected, changes, guard) {
      guardVehicle(guard);
      const row = matches(id, expected);
      if (!row) return false;
      writes.push({ changes, guard });
      rows.set(id, { ...row, ...changes, version: row.version + 1 });
      return true;
    },
    async remove(id, expected) {
      if (!matches(id, expected)) return false;
      return rows.delete(id);
    },
  };
  return { ports, rows, writes, commands: createLoadScheduleCommands(ports, () => NOW) };
}

const seen = { id: 1, version: 1 };

describe("create", () => {
  it("leaves a proposal pending, remembering the proposed plate", async () => {
    const t = fake();
    await t.commands.create(proposer, input({ weightTons: 9 }));
    expect(t.rows.get(1)).toMatchObject({ status: "por_confirmar", plate: "GZZ184", proposedPlate: "GZZ184", weightTons: 9, createdBy: "esperanza" });
  });

  it("lets the proposer save a vehicle without capacity", async () => {
    const t = fake();
    await t.commands.create(proposer, input({ vehicleId: 3 }));
    expect(t.rows.get(1)).toMatchObject({ status: "por_confirmar" });
  });

  it("starts the admin's rows confirmed, with the capacity guard", async () => {
    const t = fake();
    await t.commands.create(admin, input());
    expect(t.rows.get(1)).toMatchObject({ status: "confirmado", proposedPlate: null, confirmedBy: "leidy", confirmedAt: NOW });
    expect(t.writes[0]).toMatchObject({ guard: { vehicleId: 1, weightTons: 8 } });
  });

  it("refuses an admin row over capacity or without it", async () => {
    await expect(fake().commands.create(admin, input({ weightTons: 8.5 }))).rejects.toThrow(/supera/);
    await expect(fake().commands.create(admin, input({ vehicleId: 3 }))).rejects.toThrow(/capacidad registrada/);
  });

  it("refuses a past date from the proposer and an inactive vehicle from anyone", async () => {
    await expect(fake().commands.create(proposer, input({ date: "2026-12-29" }))).rejects.toThrow(TurnError);
    await expect(fake().commands.create(proposer, input({ vehicleId: 4 }))).rejects.toThrow(/activos/);
    await expect(fake().commands.create(proposer, input({ vehicleId: 99 }))).rejects.toThrow(/no existe/);
  });
});

describe("update", () => {
  it("lets the proposer change a pending row and resets the proposed plate", async () => {
    const t = fake([record({ plate: "TRN084", vehicleId: 2 })]);
    await t.commands.update(proposer, seen, input({ vehicleId: 2 }));
    expect(t.rows.get(1)).toMatchObject({ plate: "TRN084", proposedPlate: "TRN084", proposedVehicleId: 2, version: 2 });
  });

  it("keeps the proposed plate when the admin changes the vehicle", async () => {
    const t = fake([record()]);
    await t.commands.update(admin, seen, input({ vehicleId: 2 }));
    expect(t.rows.get(1)).toMatchObject({ plate: "TRN084", proposedPlate: "GZZ184", status: "por_confirmar" });
  });

  it("guards the capacity of a confirmed row only", async () => {
    const pending = fake([record()]);
    await pending.commands.update(admin, seen, input({ weightTons: 9 }));
    expect(pending.rows.get(1)?.weightTons).toBe(9);
    await expect(fake([record({ status: "confirmado" })]).commands.update(admin, seen, input({ weightTons: 9 }))).rejects.toThrow(/supera/);
  });

  it("leaves the proposer looking once confirmed", async () => {
    await expect(fake([record({ status: "confirmado" })]).commands.update(proposer, seen, input())).rejects.toThrow(TurnError);
  });

  it("refuses the proposer moving a row to the past", async () => {
    await expect(fake([record()]).commands.update(proposer, seen, input({ date: "2026-12-29" }))).rejects.toThrow(/posterior/);
  });
});

describe("confirm", () => {
  it("confirms what the admin saw", async () => {
    const t = fake([record()]);
    await t.commands.confirm(admin, seen, null);
    expect(t.rows.get(1)).toMatchObject({ status: "confirmado", confirmedBy: "leidy", confirmedAt: NOW, plate: "GZZ184" });
    expect(t.writes[0]).toMatchObject({ guard: { vehicleId: 1, weightTons: 8 } });
  });

  it("may use another vehicle, keeping the proposed plate", async () => {
    const t = fake([record({ weightTons: 9 })]);
    await t.commands.confirm(admin, seen, 2);
    expect(t.rows.get(1)).toMatchObject({ status: "confirmado", plate: "TRN084", vehicleId: 2, proposedPlate: "GZZ184" });
  });

  it("refuses over capacity, without capacity, inactive or gone", async () => {
    await expect(fake([record({ weightTons: 9 })]).commands.confirm(admin, seen, null)).rejects.toThrow(/supera/);
    await expect(fake([record()]).commands.confirm(admin, seen, 3)).rejects.toThrow(/capacidad registrada/);
    await expect(fake([record()]).commands.confirm(admin, seen, 4)).rejects.toThrow(/activos/);
    await expect(fake([record({ vehicleId: null })]).commands.confirm(admin, seen, null)).rejects.toThrow(/no existe/);
  });

  it("never confirms something that changed since it was seen", async () => {
    const t = fake([record({ version: 2 })]);
    await expect(t.commands.confirm(admin, seen, null)).rejects.toThrow(/cambió/);
    expect(t.writes).toEqual([]);
  });

  it("reports a change that lands between the read and the write", async () => {
    const t = fake([record()]);
    const commands = createLoadScheduleCommands({ ...t.ports, update: async () => false }, () => NOW);
    await expect(commands.confirm(admin, seen, null)).rejects.toThrow(/cambió/);
  });
});

describe("trip steps", () => {
  it("records departure and arrival, and undoes each", async () => {
    const t = fake([record({ status: "confirmado" })]);
    await t.commands.apply(admin, { id: 1, version: 1 }, "depart");
    expect(t.rows.get(1)).toMatchObject({ status: "en_camino", departedAt: NOW });
    await t.commands.apply(admin, { id: 1, version: 2 }, "arrive");
    expect(t.rows.get(1)).toMatchObject({ status: "cumplido", arrivedAt: NOW });
    await t.commands.apply(admin, { id: 1, version: 3 }, "undoArrive");
    expect(t.rows.get(1)).toMatchObject({ status: "en_camino", arrivedAt: null });
    await t.commands.apply(admin, { id: 1, version: 4 }, "undoDepart");
    expect(t.rows.get(1)).toMatchObject({ status: "confirmado", departedAt: null });
  });

  it("records who cancelled", async () => {
    const t = fake([record({ status: "en_camino" })]);
    await t.commands.apply(admin, seen, "cancel");
    expect(t.rows.get(1)).toMatchObject({ status: "cancelado", cancelledBy: "leidy", cancelledAt: NOW });
  });

  it("refuses a step the status does not allow", async () => {
    await expect(fake([record()]).commands.apply(admin, seen, "depart")).rejects.toThrow(TurnError);
  });

  it("is the admin's alone", async () => {
    const t = fake([record()]);
    await expect(t.commands.apply(proposer, seen, "cancel")).rejects.toThrow(ForbiddenError);
    await expect(t.commands.confirm(proposer, seen, null)).rejects.toThrow(ForbiddenError);
  });
});

describe("remove", () => {
  it("lets the proposer delete a pending row", async () => {
    const t = fake([record()]);
    await t.commands.remove(proposer, seen);
    expect(t.rows.size).toBe(0);
  });

  it("refuses a confirmed row, a changed one and the admin", async () => {
    await expect(fake([record({ status: "confirmado" })]).commands.remove(proposer, seen)).rejects.toThrow(TurnError);
    await expect(fake([record({ version: 3 })]).commands.remove(proposer, seen)).rejects.toThrow(/cambió/);
    await expect(fake([record()]).commands.remove(admin, seen)).rejects.toThrow(TurnError);
  });

  it("says so when the row is gone", async () => {
    await expect(fake().commands.remove(proposer, seen)).rejects.toThrow(/ya no existe/);
  });
});
