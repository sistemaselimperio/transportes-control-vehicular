import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import type { TripRecord } from "../domain/duration-estimate";
import { TurnError, type TurnActor } from "../domain/turn-rules";
import type { TurnStatus } from "../domain/turn-status";
import {
  createTurnCommands,
  type TurnDayRecord,
  type TurnPatch,
  type TurnPorts,
  type TurnFields,
  type TurnRecord,
} from "./turn-commands";

const OPEN = new Date("2026-11-27T15:00:00Z");
const BEFORE = new Date("2026-11-27T11:00:00Z");
const AFTER = new Date("2026-11-27T23:00:00Z");

const admin: TurnActor = { userId: "admin", canAdmin: true, canEnturn: false };
const enturner: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true };
const nobody: TurnActor = { userId: "x", canAdmin: false, canEnturn: false };

const DAY: TurnDayRecord = {
  id: 1,
  date: "2026-11-27",
  opensAt: new Date("2026-11-27T12:00:00Z"),
  closesAt: new Date("2026-11-27T22:00:00Z"),
};

const FILE = "turnos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf";

const turn = (over: Partial<TurnRecord> & { id: number }): TurnRecord => ({
  turnDayId: 1,
  status: "pendiente",
  vehicleId: null,
  product: null,
  remissionNumber: null,
  destination: "Finca",
  weightTons: 4.2,
  filePath: null,
  neededAt: new Date("2026-11-27T13:00:00Z"),
  estimatedDurationMinutes: null,
  departedAt: null,
  arrivedAt: null,
  notFulfilledReason: null,
  notes: null,
  createdBy: "e1",
  createdByName: "Rocío",
  ...over,
});

const assigned = (id: number, vehicleId: number, status: TurnStatus = "asignado", over: Partial<TurnRecord> = {}) =>
  turn({ id, status, vehicleId, estimatedDurationMinutes: 120, ...over });

interface Seed {
  days?: TurnDayRecord[];
  turns?: TurnRecord[];
  vehicles?: Record<number, { status: string; capacity: number | null }>;
  trips?: TripRecord[];
}

function fakePorts(seed: Seed = {}) {
  const days = [...(seed.days ?? [DAY])];
  const turns = [...(seed.turns ?? [])];
  const vehicles = seed.vehicles ?? { 5: { status: "ACTIVE", capacity: 20 }, 6: { status: "IDLE", capacity: 20 }, 7: { status: "ACTIVE", capacity: 3 }, 8: { status: "ACTIVE", capacity: null } };
  const calls = {
    insertedDays: [] as unknown[],
    windows: [] as unknown[],
    inserted: [] as Array<Record<string, unknown>>,
    updated: [] as ({ id: number } & TurnFields)[],
    transitions: [] as Array<{ id: number; expected: TurnStatus; patch: TurnPatch }>,
    deleted: [] as unknown[],
    updateExpected: [] as unknown[],
  };
  let transitionApplies = true;
  const ports: TurnPorts = {
    findDayByDate: async (date) => days.find((d) => d.date === date) ?? null,
    findDay: async (id) => days.find((d) => d.id === id) ?? null,
    insertDay: async (input) => {
      calls.insertedDays.push(input);
      return { id: 99, date: input.date, opensAt: input.opensAt, closesAt: input.closesAt };
    },
    updateDayWindow: async (id, opensAt, closesAt) => void calls.windows.push({ id, opensAt, closesAt }),
    findVehicle: async (id) => (id in vehicles ? { id, ...vehicles[id] } : null),
    listActiveTurns: async (dayId) => turns.filter((t) => t.turnDayId === dayId),
    findTurn: async (id) => turns.find((t) => t.id === id) ?? null,
    findTurnFile: async (id) => {
      const t = turns.find((x) => x.id === id);
      return t ? { filePath: t.filePath, createdBy: t.createdBy } : null;
    },
    findLiveRemission: async (number) => {
      const t = turns.find((x) => x.remissionNumber === number && x.status !== "no_cumplido" && x.status !== "cancelado");
      return t ? { id: t.id } : null;
    },
    listFulfilledTrips: async () => seed.trips ?? [],
    insertTurn: async (input) => void calls.inserted.push({ ...input }),
    updateTurn: async (id, expected, fields) => {
      calls.updated.push({ id, ...fields });
      calls.updateExpected.push(expected);
      return transitionApplies;
    },
    saveTransition: async (id, expected, patch) => {
      calls.transitions.push({ id, expected, patch });
      return transitionApplies;
    },
    deleteTurn: async (id) => void calls.deleted.push({ id }),
  };
  return { ports, calls, failTransitions: () => void (transitionApplies = false) };
}

describe("createDay", () => {
  const input = { date: "2026-11-28", opensAt: new Date("2026-11-28T12:00:00Z"), closesAt: new Date("2026-11-28T22:00:00Z") };

  it("creates the jornada for an admin", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).createDay(admin, input);
    expect(calls.insertedDays).toEqual([{ ...input, createdBy: "admin" }]);
  });
  it("refuses an enturner", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).createDay(enturner, input)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("refuses a second jornada on the same date", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).createDay(admin, { ...input, date: "2026-11-27" })).rejects.toThrow(/Ya existe/);
  });
  it("refuses an inverted window", async () => {
    const { ports } = fakePorts();
    await expect(
      createTurnCommands(ports, () => OPEN).createDay(admin, { ...input, closesAt: input.opensAt }),
    ).rejects.toBeInstanceOf(TurnError);
  });
});

describe("updateWindow", () => {
  const window = { opensAt: DAY.opensAt, closesAt: new Date("2026-11-27T23:30:00Z") };

  it("lets an admin extend, even after the window closed", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => AFTER).updateWindow(admin, 1, window);
    expect(calls.windows).toEqual([{ id: 1, ...window }]);
  });
  it("refuses an enturner", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).updateWindow(enturner, 1, window)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("refuses an inverted window", async () => {
    const { ports } = fakePorts();
    await expect(
      createTurnCommands(ports, () => OPEN).updateWindow(admin, 1, { opensAt: window.closesAt, closesAt: window.opensAt }),
    ).rejects.toBeInstanceOf(TurnError);
  });
  it("fails on a jornada that does not exist", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).updateWindow(admin, 42, window)).rejects.toBeInstanceOf(TurnError);
  });
});

describe("enturn (create a request)", () => {
  const input = { turnDayId: 1, destination: " Finca La Esperanza ", weightKg: 4200, neededTime: "08:30", remissionNumber: "CEM-320", filePath: FILE };
  // 08:30 Bogotá on 2026-11-27 is 13:30Z.
  const NEEDED = new Date("2026-11-27T13:30:00Z");

  it("creates a pendiente request while open: tons, needed instant in Bogotá time, file and remission", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(enturner, input);
    expect(calls.inserted).toEqual([
      {
        turnDayId: 1,
        remissionNumber: "CEM-320",
        destination: "Finca La Esperanza",
        weightTons: 4.2,
        filePath: FILE,
        neededAt: NEEDED,
        notes: null,
        createdBy: "e1",
      },
    ]);
  });
  it("keeps the note trimmed, and a blank one becomes null", async () => {
    const { ports, calls } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await commands.enturn(enturner, { ...input, notes: "  Llamar antes de llegar  " });
    await commands.enturn(enturner, { ...input, notes: "   " });
    await commands.enturn(enturner, { ...input, notes: null });
    expect(calls.inserted.map((i) => i.notes)).toEqual(["Llamar antes de llegar", null, null]);
  });
  it("refuses a note over 500 characters and accepts exactly 500", async () => {
    const { ports } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.enturn(enturner, { ...input, notes: "x".repeat(501) })).rejects.toThrow("La observación es demasiado larga.");
    await expect(commands.enturn(enturner, { ...input, notes: "x".repeat(500) })).resolves.toBeUndefined();
  });
  it("creates one typed by hand: no file and no remission number", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, remissionNumber: null, filePath: null });
    expect(calls.inserted[0]).toMatchObject({ remissionNumber: null, filePath: null });
  });
  it("creates one without an hour: neededAt stays null", async () => {
    const { ports, calls } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await commands.enturn(enturner, { ...input, neededTime: null });
    await commands.enturn(enturner, { ...input, neededTime: "" });
    expect(calls.inserted.map((i) => i.neededAt)).toEqual([null, null]);
  });
  it("rounds the weight to tons with three decimals", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, weightKg: 12345 });
    expect(calls.inserted[0]).toMatchObject({ weightTons: 12.345 });
  });
  it("refuses a blank address, a bad hour and a bad weight", async () => {
    const { ports } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.enturn(enturner, { ...input, destination: "  " })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.enturn(enturner, { ...input, neededTime: "8:30pm" })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.enturn(enturner, { ...input, weightKg: 0 })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.enturn(enturner, { ...input, weightKg: 100_001 })).rejects.toBeInstanceOf(TurnError);
  });
  it("refuses a file path that is not a turn file", async () => {
    const { ports } = fakePorts();
    await expect(
      createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, filePath: "recibos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf" }),
    ).rejects.toBeInstanceOf(TurnError);
  });
  it("refuses an enturner outside the window", async () => {
    for (const now of [BEFORE, AFTER]) {
      const { ports } = fakePorts();
      await expect(createTurnCommands(ports, () => now).enturn(enturner, input)).rejects.toBeInstanceOf(TurnError);
    }
  });
  it("lets an admin create outside the window", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => AFTER).enturn(admin, input);
    expect(calls.inserted).toHaveLength(1);
  });
  it("refuses a user without a flag", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).enturn(nobody, input)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("fails on a jornada that does not exist", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).enturn(admin, { ...input, turnDayId: 42 })).rejects.toBeInstanceOf(TurnError);
  });

  describe("one remission per request", () => {
    it.each<TurnStatus>(["pendiente", "asignado", "en_camino", "cumplido"])("refuses a remission already used by a %s request", async (status) => {
      const { ports, calls } = fakePorts({ turns: [turn({ id: 7, status, remissionNumber: "CEM-320", vehicleId: status === "pendiente" ? null : 5 })] });
      await expect(createTurnCommands(ports, () => OPEN).enturn(enturner, input)).rejects.toThrow(/CEM-320/);
      expect(calls.inserted).toHaveLength(0);
    });
    it.each<TurnStatus>(["cancelado", "no_cumplido"])("allows it again after the other request was %s", async (status) => {
      const { ports, calls } = fakePorts({ turns: [turn({ id: 7, status, remissionNumber: "CEM-320" })] });
      await createTurnCommands(ports, () => OPEN).enturn(enturner, input);
      expect(calls.inserted).toHaveLength(1);
    });
    it("does not check a request without a number", async () => {
      const { ports, calls } = fakePorts({ turns: [turn({ id: 7, remissionNumber: "CEM-320" })] });
      await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, remissionNumber: null });
      expect(calls.inserted).toHaveLength(1);
    });
  });
});

describe("isRemissionTaken", () => {
  it("tells whether a live request already uses the number, normalized", async () => {
    const { ports } = fakePorts({ turns: [turn({ id: 7, remissionNumber: "CEM-320" })] });
    const commands = createTurnCommands(ports, () => OPEN);
    expect(await commands.isRemissionTaken(enturner, "cem - 320")).toEqual({ number: "CEM-320", taken: true });
    expect(await commands.isRemissionTaken(enturner, "CEM-321")).toEqual({ number: "CEM-321", taken: false });
    expect(await commands.isRemissionTaken(enturner, "---")).toEqual({ number: null, taken: false });
  });
  it("refuses a user without a flag", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).isRemissionTaken(nobody, "CEM-1")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("updateTurn", () => {
  const queue = [turn({ id: 1 }), turn({ id: 2, createdBy: "e2" }), assigned(3, 5), turn({ id: 4, remissionNumber: "CEM-1" }), turn({ id: 5, status: "cumplido", vehicleId: 5 })];
  const fields = { destination: " Obra ", weightKg: 1500, neededTime: "10:00", remissionNumber: "CEM-9" };

  it("lets an enturner edit her own pending request while open", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, fields);
    expect(calls.updated).toEqual([
      { id: 1, remissionNumber: "CEM-9", destination: "Obra", weightTons: 1.5, neededAt: new Date("2026-11-27T15:00:00Z"), notes: null },
    ]);
  });
  it("saves the edited note trimmed, clears it when blank and refuses a long one", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await commands.updateTurn(enturner, 1, { ...fields, notes: " Portón azul " });
    await commands.updateTurn(enturner, 1, { ...fields, notes: "" });
    expect(calls.updated.map((u) => u.notes)).toEqual(["Portón azul", null]);
    await expect(commands.updateTurn(enturner, 1, { ...fields, notes: "x".repeat(501) })).rejects.toThrow("La observación es demasiado larga.");
  });
  it("clears the hour when it is edited to blank", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, { ...fields, neededTime: null });
    expect(calls.updated[0]).toMatchObject({ id: 1, neededAt: null });
  });
  it("refuses an enturner on another's request, an assigned one or a closed window", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.updateTurn(enturner, 2, fields)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.updateTurn(enturner, 3, fields)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createTurnCommands(ports, () => AFTER).updateTurn(enturner, 1, fields)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("lets an admin edit an assigned request any time", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => AFTER).updateTurn(admin, 3, fields);
    expect(calls.updated).toHaveLength(1);
  });
  it("refuses a finished request, even to an admin", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 5, fields)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("refuses a remission number that another live request uses, but not its own", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.updateTurn(admin, 1, { ...fields, remissionNumber: "CEM-1" })).rejects.toThrow(/CEM-1/);
    await commands.updateTurn(admin, 4, { ...fields, remissionNumber: "CEM-1" });
    expect(calls.updated).toHaveLength(1);
  });
  it("writes only while the request keeps the status it was checked with", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, fields);
    expect(calls.updateExpected).toEqual(["pendiente"]);
  });
  it("refuses the edit when the request was assigned meanwhile", async () => {
    const { ports, failTransitions } = fakePorts({ turns: queue });
    failTransitions();
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, fields)).rejects.toThrow(/cambió/);
  });
  it("validates the fields", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 1, { ...fields, destination: "" })).rejects.toBeInstanceOf(TurnError);
  });
  it("fails on a request that does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 99, fields)).rejects.toBeInstanceOf(TurnError);
  });
});

describe("assign", () => {
  const queue = [
    turn({ id: 1 }),
    assigned(2, 5, "asignado", { neededAt: new Date("2026-11-27T13:30:00Z") }),
    assigned(3, 5, "asignado", { neededAt: new Date("2026-11-27T20:00:00Z") }),
    assigned(4, 5, "en_camino", { neededAt: new Date("2026-11-27T12:00:00Z"), departedAt: new Date("2026-11-27T12:00:00Z") }),
  ];

  it("assigns an active vehicle at any time: asignado with the duration persisted", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => AFTER).assign(admin, 1, { vehicleId: 7 });
    expect(calls.transitions).toEqual([
      { id: 1, expected: "pendiente", patch: expect.objectContaining({ status: "asignado", vehicleId: 7, estimatedDurationMinutes: 120 }) },
    ]);
  });
  it("persists the duration Leidy picked", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 7, durationMinutes: 45 });
    expect(calls.transitions[0].patch.estimatedDurationMinutes).toBe(45);
  });
  it("starts from the history median of the address when no duration is given", async () => {
    const departedAt = new Date("2026-11-20T13:00:00Z");
    const trips: TripRecord[] = [{ destination: "finca", status: "cumplido", departedAt, arrivedAt: new Date(departedAt.getTime() + 75 * 60_000) }];
    const { ports, calls } = fakePorts({ turns: queue, trips });
    await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 7 });
    expect(calls.transitions[0].patch.estimatedDurationMinutes).toBe(75);
  });
  it("warns, without blocking, when the vehicle is busy and says until when", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    // Turn 1 needs 13:00Z for 120 min; vehicle 5 has turn 2 at 13:30Z for 120 min and turn 4 on the road since 12:00Z.
    const result = await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 5 });
    expect(calls.transitions).toHaveLength(1);
    expect(result.warnings.join(" ")).toMatch(/ocupado hasta las 10:30 a\. m\./);
  });
  it("warns, without blocking, when the capacity is below the weight or unknown", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    expect((await commands.assign(admin, 1, { vehicleId: 7 })).warnings.join(" ")).toMatch(/capacidad/);
    expect((await commands.assign(admin, 1, { vehicleId: 8 })).warnings.join(" ")).toMatch(/sin capacidad/);
    expect(calls.transitions).toHaveLength(2);
  });
  it("does not warn about a busy vehicle when the request has no hour", async () => {
    const open = [turn({ id: 1, neededAt: null }), ...queue.slice(1)];
    const { ports } = fakePorts({ turns: open });
    expect((await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 5 })).warnings).toEqual([]);
  });
  it("a vehicle freed by a finished trip is not busy", async () => {
    const done = [turn({ id: 1 }), assigned(2, 5, "cumplido", { neededAt: new Date("2026-11-27T13:00:00Z") })];
    const { ports } = fakePorts({ turns: done });
    expect((await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 5 })).warnings).toEqual([]);
  });
  it("changes the vehicle of an asignado request", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).assign(admin, 2, { vehicleId: 7 });
    expect(calls.transitions[0]).toMatchObject({ id: 2, expected: "asignado", patch: { status: "asignado", vehicleId: 7 } });
  });
  it("unassigns back to pendiente, forgetting the estimate", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const result = await createTurnCommands(ports, () => OPEN).assign(admin, 2, { vehicleId: null });
    expect(calls.transitions[0].patch).toMatchObject({ status: "pendiente", vehicleId: null, estimatedDurationMinutes: null });
    expect(result.warnings).toEqual([]);
  });
  it("refuses to change the vehicle of a request already on the road", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).assign(admin, 4, { vehicleId: 7 })).rejects.toBeInstanceOf(TurnError);
    expect(calls.transitions).toHaveLength(0);
  });
  it("refuses a vehicle that is not active or does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.assign(admin, 1, { vehicleId: 6 })).rejects.toThrow(/activos/);
    await expect(commands.assign(admin, 1, { vehicleId: 77 })).rejects.toBeInstanceOf(TurnError);
  });
  it("refuses an enturner", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).assign(enturner, 1, { vehicleId: 5 })).rejects.toBeInstanceOf(ForbiddenError);
    expect(calls.transitions).toHaveLength(0);
  });
  it("fails on a request that does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).assign(admin, 99, { vehicleId: 5 })).rejects.toBeInstanceOf(TurnError);
  });
  it("tells the user when the request changed under them", async () => {
    const { ports, failTransitions } = fakePorts({ turns: queue });
    failTransitions();
    await expect(createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 7 })).rejects.toThrow(/cambió/);
  });
});

describe("trip steps (Salió, Llegó, No cumplido)", () => {
  const queue = [
    turn({ id: 1 }),
    assigned(2, 5),
    assigned(3, 5, "en_camino", { departedAt: new Date("2026-11-27T13:20:00Z") }),
    assigned(4, 5, "cumplido", { departedAt: new Date("2026-11-27T13:20:00Z"), arrivedAt: OPEN }),
  ];

  it("departs an asignado request now", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).depart(admin, 2);
    expect(calls.transitions).toEqual([{ id: 2, expected: "asignado", patch: expect.objectContaining({ status: "en_camino", departedAt: OPEN }) }]);
  });
  it("arrives an en_camino request now, freeing the vehicle", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).arrive(admin, 3);
    expect(calls.transitions[0]).toMatchObject({ id: 3, expected: "en_camino", patch: { status: "cumplido", arrivedAt: OPEN } });
  });
  it("arrives without departing: departure is the needed hour", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).arrive(admin, 2);
    expect(calls.transitions[0].patch).toMatchObject({ status: "cumplido", departedAt: new Date("2026-11-27T13:00:00Z"), arrivedAt: OPEN });
  });
  it("marks not fulfilled with a reason", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).markNotFulfilled(admin, 3, "  Se varó el camión ");
    expect(calls.transitions[0]).toMatchObject({ id: 3, patch: { status: "no_cumplido", notFulfilledReason: "Se varó el camión" } });
  });
  it("requires the reason", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).markNotFulfilled(admin, 3, " ")).rejects.toBeInstanceOf(TurnError);
  });
  it("refuses a step the status does not allow", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.depart(admin, 1)).rejects.toBeInstanceOf(TurnError);
    await expect(commands.depart(admin, 3)).rejects.toBeInstanceOf(TurnError);
    await expect(commands.arrive(admin, 1)).rejects.toBeInstanceOf(TurnError);
    await expect(commands.arrive(admin, 4)).rejects.toBeInstanceOf(TurnError);
    await expect(commands.markNotFulfilled(admin, 4, "x")).rejects.toBeInstanceOf(TurnError);
  });
  it("is for Leidy only: not even the author", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.depart(enturner, 2)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.arrive(enturner, 2)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.markNotFulfilled(enturner, 2, "x")).rejects.toBeInstanceOf(ForbiddenError);
    expect(calls.transitions).toHaveLength(0);
  });
  it("fails on a request that does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).depart(admin, 99)).rejects.toBeInstanceOf(TurnError);
  });
  it("tells the user when the request changed under them", async () => {
    const { ports, failTransitions } = fakePorts({ turns: queue });
    failTransitions();
    await expect(createTurnCommands(ports, () => OPEN).depart(admin, 2)).rejects.toThrow(/cambió/);
  });
});

describe("cancel", () => {
  const queue = [turn({ id: 1 }), turn({ id: 2, createdBy: "e2" }), assigned(3, 5), assigned(4, 5, "en_camino", { departedAt: OPEN })];

  it("cancels an own pending request while open, recording who and when", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).cancel(enturner, 1);
    expect(calls.transitions).toEqual([
      { id: 1, expected: "pendiente", patch: expect.objectContaining({ status: "cancelado", cancelledBy: "e1", cancelledAt: OPEN }) },
    ]);
  });
  it("refuses another user's request to an enturner", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).cancel(enturner, 2)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("refuses an enturner on her own request once assigned", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).cancel(enturner, 3)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("refuses an enturner once the window closed", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => AFTER).cancel(enturner, 1)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("lets an admin cancel a pendiente or asignado request any time, but not one on the road", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => AFTER);
    await commands.cancel(admin, 3);
    expect(calls.transitions).toHaveLength(1);
    await expect(commands.cancel(admin, 4)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("fails on a request that does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).cancel(admin, 99)).rejects.toBeInstanceOf(TurnError);
  });
});

describe("delete", () => {
  const queue = [turn({ id: 1 }), turn({ id: 2, createdBy: "e2" })];

  it("lets an admin delete any request any time", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => AFTER).deleteTurn(admin, 1);
    expect(calls.deleted).toEqual([{ id: 1 }]);
  });
  it("refuses an enturner, even for her own request while open", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).deleteTurn(enturner, 1)).rejects.toBeInstanceOf(ForbiddenError);
    expect(calls.deleted).toHaveLength(0);
  });
  it("fails friendly on a request that does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).deleteTurn(admin, 99)).rejects.toThrow("ya no existe");
  });
});

describe("fileOf (who may see the remission file)", () => {
  const queue = [turn({ id: 1, filePath: FILE, createdBy: "e1" }), turn({ id: 2, createdBy: "e1" })];

  it("gives the path to an admin and to the uploader", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    expect(await commands.fileOf(admin, 1)).toBe(FILE);
    expect(await commands.fileOf(enturner, 1)).toBe(FILE);
  });
  it("refuses another enturner and a user without a flag", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.fileOf({ ...enturner, userId: "e2" }, 1)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.fileOf(nobody, 1)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("is null when the request has no file or does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    expect(await commands.fileOf(admin, 2)).toBeNull();
    expect(await commands.fileOf(admin, 99)).toBeNull();
  });
});
