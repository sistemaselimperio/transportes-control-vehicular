import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import type { TripRecord } from "../domain/duration-estimate";
import { DEFAULT_HOURS, hoursOf, windowsFromHours } from "../domain/jornada-hours";
import { TurnError, type JornadaWindows, type TurnActor } from "../domain/turn-rules";
import type { TurnStatus } from "../domain/turn-status";
import { bogotaInstant } from "../domain/turn-window";
import {
  createTurnCommands,
  type CapacityGuard,
  type StopWrite,
  type TurnDayRecord,
  type TurnEdit,
  type TurnPatch,
  type TurnPorts,
  type TurnRecord,
  type TurnStopRecord,
} from "./turn-commands";

const OPEN = new Date("2026-11-27T15:00:00Z");
const BEFORE = new Date("2026-11-27T11:00:00Z");
const AFTER = new Date("2026-11-27T23:00:00Z");

const admin: TurnActor = { userId: "admin", canAdmin: true, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };
const enturner: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true, requiresClientLocation: false, requiresCompanyPoint: false };
/** Sandra: every stop must link to a finca of the catalog. */
const cataloger: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true, requiresClientLocation: true, requiresCompanyPoint: false };
/** Yohana: every stop must pick a company point. */
const pointer: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true, requiresClientLocation: false, requiresCompanyPoint: true };
const nobody: TurnActor = { userId: "x", canAdmin: false, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };

const DAY: TurnDayRecord = {
  id: 1,
  date: "2026-11-27",
  opensAt: new Date("2026-11-27T12:00:00Z"),
  closesAt: new Date("2026-11-27T22:00:00Z"),
  dayWindowEnabled: true,
  earlyOpensAt: new Date("2026-11-26T12:00:00Z"),
  earlyClosesAt: new Date("2026-11-26T22:00:00Z"),
};
/** Thursday 10:00 Bogotá: the early window of DAY (Friday) is open. */
const EARLY = new Date("2026-11-26T15:00:00Z");

const FILE = "turnos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf";
const FILE_2 = "turnos/2026/11/223e4567-e89b-42d3-a456-426614174000.pdf";
const FILE_3 = "turnos/2026/11/323e4567-e89b-42d3-a456-426614174000.pdf";

const stop = (id: number, over: Partial<TurnStopRecord> = {}): TurnStopRecord => ({
  id,
  position: 1,
  status: "activa",
  remissionNumber: null,
  destination: "Finca",
  mapsUrl: null,
  weightTons: 4.2,
  filePath: null,
  clientLocationId: null,
  companyPointId: null,
  cancelledAt: null,
  cancelledBy: null,
  ...over,
});

/** A request with one stop (id turn * 10 + 1) carrying the flat fields given, unless `stops` is given. */
const turn = (over: Partial<TurnRecord> & { id: number }): TurnRecord => {
  const base = {
    turnDayId: 1,
    status: "pendiente" as TurnStatus,
    vehicleId: null,
    product: null,
    remissionNumber: null,
    destination: "Finca",
    weightTons: 4.2,
    neededAt: new Date("2026-11-27T13:00:00Z"),
    estimatedDurationMinutes: null,
    departedAt: null,
    arrivedAt: null,
    notFulfilledReason: null,
    notes: null,
    createdBy: "e1",
    createdByName: "Rocío",
    creatorRequiresClientLocation: false,
    creatorRequiresCompanyPoint: false,
    ...over,
  };
  return {
    ...base,
    stops: over.stops ?? [stop(over.id * 10 + 1, { remissionNumber: base.remissionNumber, destination: base.destination, weightTons: base.weightTons })],
  };
};

const assigned = (id: number, vehicleId: number, status: TurnStatus = "asignado", over: Partial<TurnRecord> = {}) =>
  turn({ id, status, vehicleId, estimatedDurationMinutes: 120, ...over });

interface Seed {
  days?: TurnDayRecord[];
  turns?: TurnRecord[];
  vehicles?: Record<number, { status: string; capacity: number | null }>;
  trips?: TripRecord[];
  files?: Record<number, { filePath: string | null; createdBy: string | null }>;
  /** Fincas of the catalog. */
  locations?: number[];
  /** Fincas of the catalog without a Google Maps link. */
  locationsWithoutMaps?: number[];
  /** Company points (rows of `company_points`). */
  points?: number[];
  /** Active public puntos by uuid: the `company_points` id they already have, or null when they have no row yet (created on demand as 500). */
  puntos?: Record<string, number | null>;
}

function fakePorts(seed: Seed = {}) {
  const days = [...(seed.days ?? [DAY])];
  const turns = [...(seed.turns ?? [])];
  const vehicles = seed.vehicles ?? { 5: { status: "ACTIVE", capacity: 20 }, 6: { status: "IDLE", capacity: 20 }, 7: { status: "ACTIVE", capacity: 3 }, 8: { status: "ACTIVE", capacity: null }, 9: { status: "ACTIVE", capacity: 30 } };
  const locations = seed.locations ?? [9, 10];
  const locationsWithoutMaps = seed.locationsWithoutMaps ?? [];
  const points = seed.points ?? [4, 5];
  const puntos = seed.puntos ?? { "11111111-1111-4111-8111-111111111111": 4, "22222222-2222-4222-8222-222222222222": null };
  const calls = {
    insertedDays: [] as unknown[],
    /** Each `saveDays` call: the rows written together and who wrote them. */
    savedDays: [] as Array<{ rows: unknown[]; createdBy: string }>,
    inserted: [] as Array<Record<string, unknown>>,
    edits: [] as Array<{ id: number; expected: TurnStatus; edit: TurnEdit }>,
    transitions: [] as Array<{ id: number; expected: TurnStatus; patch: TurnPatch }>,
    deleted: [] as unknown[],
    ensured: [] as Array<{ puntoId: string; createdBy: string }>,
    /** The capacity guards that traveled with a write, to be checked again inside its transaction. */
    guards: [] as CapacityGuard[],
  };
  let transitionApplies = true;
  const ports: TurnPorts = {
    findDayByDate: async (date) => days.find((d) => d.date === date) ?? null,
    findDay: async (id) => days.find((d) => d.id === id) ?? null,
    insertDayIfAbsent: async (input) => {
      if (days.some((d) => d.date === input.date)) return null;
      calls.insertedDays.push(input);
      const record: TurnDayRecord = { id: 100, date: input.date, opensAt: input.opensAt, closesAt: input.closesAt, dayWindowEnabled: input.dayWindowEnabled, earlyOpensAt: input.earlyOpensAt, earlyClosesAt: input.earlyClosesAt };
      days.push(record);
      return record;
    },
    findLatestDay: async () => [...days].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
    saveDays: async (rows, createdBy) => void calls.savedDays.push({ rows: [...rows], createdBy }),
    findVehicle: async (id) => (id in vehicles ? { id, plate: `TRN-${String(id).padStart(3, "0")}`, ...vehicles[id] } : null),
    findLocations: async (ids) => ids.filter((id) => locations.includes(id)).map((id) => ({ id, name: `Finca ${id}`, hasMapsUrl: !locationsWithoutMaps.includes(id) })),
    findExistingPointIds: async (ids) => ids.filter((id) => points.includes(id)),
    ensurePointForPunto: async (puntoId, createdBy) => {
      calls.ensured.push({ puntoId, createdBy });
      return puntoId in puntos ? (puntos[puntoId] ?? 500) : null;
    },
    listActiveTurns: async (dayId) => turns.filter((t) => t.turnDayId === dayId),
    findTurn: async (id) => turns.find((t) => t.id === id) ?? null,
    findStopFile: async (stopId) => seed.files?.[stopId] ?? null,
    findLiveRemission: async (number) => {
      // A cancelled request has only cancelled stops: its numbers are free again.
      const holder = turns.find((t) => t.status !== "cancelado" && t.stops.some((s) => s.status === "activa" && s.remissionNumber === number));
      return holder ? { id: holder.id } : null;
    },
    listFulfilledTrips: async () => seed.trips ?? [],
    insertTurn: async (input) => void calls.inserted.push({ ...input }),
    saveEdit: async (id, expected, edit, guard) => {
      calls.edits.push({ id, expected, edit });
      if (guard) calls.guards.push(guard);
      return transitionApplies;
    },
    saveTransition: async (id, expected, patch, guard) => {
      calls.transitions.push({ id, expected, patch });
      if (guard) calls.guards.push(guard);
      return transitionApplies;
    },
    deleteTurn: async (id) => void calls.deleted.push({ id }),
  };
  return { ports, calls, failTransitions: () => void (transitionApplies = false) };
}

/** The writes of a saved edit as [id, position, status] to compare orders at a glance. */
const order = (writes: readonly StopWrite[]) => writes.map((w) => [w.id, w.position, w.status]);

// Friday 2026-11-27 10:00 Bogotá is "today" (OPEN): DAY is today's jornada, NEXT is Saturday's, whose early window runs today.
const NEXT: TurnDayRecord = { id: 2, date: "2026-11-28", ...windowsFromHours("2026-11-28", DEFAULT_HOURS) };
/** The windows of a stored jornada, without its id and date. */
const W = ({ opensAt, closesAt, dayWindowEnabled, earlyOpensAt, earlyClosesAt }: TurnDayRecord): JornadaWindows => ({ opensAt, closesAt, dayWindowEnabled, earlyOpensAt, earlyClosesAt });

describe("saveReception", () => {
  const input = { nextEarly: { opensTime: "08:00", closesTime: "16:00" }, day: { enabled: true, opensTime: "06:30", closesTime: "17:30" } };

  it("updates today's same-day window and the next jornada's early window in one save, touching nothing else", async () => {
    const { ports, calls } = fakePorts({ days: [DAY, NEXT] });
    await createTurnCommands(ports, () => OPEN).saveReception(admin, { ...input, day: { enabled: false, opensTime: "06:30", closesTime: "17:30" } });
    expect(calls.savedDays).toEqual([
      {
        createdBy: "admin",
        rows: [
          { id: 1, date: "2026-11-27", windows: { ...W(DAY), dayWindowEnabled: false, opensAt: bogotaInstant("2026-11-27", "06:30"), closesAt: bogotaInstant("2026-11-27", "17:30") } },
          { id: 2, date: "2026-11-28", windows: { ...windowsFromHours("2026-11-28", DEFAULT_HOURS), earlyOpensAt: bogotaInstant("2026-11-27", "08:00"), earlyClosesAt: bogotaInstant("2026-11-27", "16:00") } },
        ],
      },
    ]);
  });
  it("creates the rows that do not exist, from the hours of the latest jornada", async () => {
    const { ports, calls } = fakePorts({ days: [{ ...DAY, dayWindowEnabled: false }] });
    await createTurnCommands(ports, () => OPEN).saveReception(admin, input);
    const base = hoursOf({ ...DAY, dayWindowEnabled: false });
    expect(calls.savedDays[0].rows).toEqual([
      { id: 1, date: "2026-11-27", windows: { ...W(DAY), dayWindowEnabled: true, opensAt: bogotaInstant("2026-11-27", "06:30"), closesAt: bogotaInstant("2026-11-27", "17:30") } },
      { id: null, date: "2026-11-28", windows: { ...windowsFromHours("2026-11-28", base), earlyOpensAt: bogotaInstant("2026-11-27", "08:00"), earlyClosesAt: bogotaInstant("2026-11-27", "16:00") } },
    ]);
  });
  it("creates today's jornada too when it does not exist yet", async () => {
    const { ports, calls } = fakePorts({ days: [NEXT] });
    await createTurnCommands(ports, () => OPEN).saveReception(admin, input);
    expect(calls.savedDays[0].rows).toMatchObject([{ id: null, date: "2026-11-27" }, { id: 2, date: "2026-11-28" }]);
  });
  it("on a Saturday the next jornada is Monday's, whose early window runs today (Saturday)", async () => {
    const SATURDAY = new Date("2026-11-28T15:00:00Z");
    const { ports, calls } = fakePorts({ days: [DAY, NEXT] });
    await createTurnCommands(ports, () => SATURDAY).saveReception(admin, input);
    expect(calls.savedDays[0].rows).toMatchObject([
      { id: 2, date: "2026-11-28", windows: { opensAt: bogotaInstant("2026-11-28", "06:30") } },
      { id: null, date: "2026-11-30", windows: { earlyOpensAt: bogotaInstant("2026-11-28", "08:00") } },
    ]);
  });
  it("on a Sunday nothing can be edited: no jornada today, and Monday's early window falls on Saturday", async () => {
    const SUNDAY = new Date("2026-11-29T15:00:00Z");
    const { ports, calls } = fakePorts({ days: [DAY, NEXT] });
    const commands = createTurnCommands(ports, () => SUNDAY);
    await expect(commands.saveReception(admin, input)).rejects.toThrow(/domingo/);
    await expect(commands.saveReception(admin, { nextEarly: input.nextEarly, day: null })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.saveReception(admin, { nextEarly: null, day: null })).rejects.toBeInstanceOf(TurnError);
    expect(calls.savedDays).toEqual([]);
  });
  it("can save only today's same-day window or only the next early window", async () => {
    const { ports, calls } = fakePorts({ days: [DAY, NEXT] });
    const commands = createTurnCommands(ports, () => OPEN);
    await commands.saveReception(admin, { nextEarly: null, day: input.day });
    await commands.saveReception(admin, { nextEarly: input.nextEarly, day: null });
    expect(calls.savedDays.map((c) => c.rows.length)).toEqual([1, 1]);
    expect(calls.savedDays[0].rows).toMatchObject([{ id: 1 }]);
    expect(calls.savedDays[1].rows).toMatchObject([{ id: 2 }]);
  });
  it("refuses an enturner", async () => {
    const { ports, calls } = fakePorts({ days: [DAY, NEXT] });
    await expect(createTurnCommands(ports, () => OPEN).saveReception(enturner, input)).rejects.toBeInstanceOf(ForbiddenError);
    expect(calls.savedDays).toEqual([]);
  });
  it("refuses an inverted window, either of the two, and saves nothing", async () => {
    const { ports, calls } = fakePorts({ days: [DAY, NEXT] });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.saveReception(admin, { ...input, day: { enabled: true, opensTime: "18:00", closesTime: "06:00" } })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.saveReception(admin, { ...input, nextEarly: { opensTime: "17:00", closesTime: "17:00" } })).rejects.toBeInstanceOf(TurnError);
    expect(calls.savedDays).toEqual([]);
  });
});

describe("closeReceptionNow", () => {
  it("closes today's same-day window and the next jornada's early window together, in one save", async () => {
    const { ports, calls } = fakePorts({ days: [DAY, NEXT] });
    await createTurnCommands(ports, () => OPEN).closeReceptionNow(admin);
    expect(calls.savedDays).toEqual([
      {
        createdBy: "admin",
        rows: [
          { id: 1, date: "2026-11-27", windows: { ...W(DAY), closesAt: OPEN } },
          { id: 2, date: "2026-11-28", windows: { ...W(NEXT), earlyClosesAt: OPEN } },
        ],
      },
    ]);
  });
  it("closes only the one that is open", async () => {
    const lateEarly = { ...NEXT, earlyOpensAt: bogotaInstant("2026-11-27", "18:00"), earlyClosesAt: bogotaInstant("2026-11-27", "20:00") };
    const { ports, calls } = fakePorts({ days: [DAY, lateEarly] });
    await createTurnCommands(ports, () => OPEN).closeReceptionNow(admin);
    expect(calls.savedDays[0].rows).toEqual([{ id: 1, date: "2026-11-27", windows: { ...W(DAY), closesAt: OPEN } }]);
  });
  it("leaves today's own early window alone, even when it is still open", async () => {
    const extended = { ...DAY, earlyClosesAt: bogotaInstant("2026-11-27", "20:00") };
    const { ports, calls } = fakePorts({ days: [extended] });
    await createTurnCommands(ports, () => OPEN).closeReceptionNow(admin);
    expect(calls.savedDays[0].rows).toEqual([{ id: 1, date: "2026-11-27", windows: { ...W(extended), closesAt: OPEN } }]);
  });
  it("on a Sunday only considers windows running today: Monday's early window (Saturday's) is left alone", async () => {
    const SUNDAY = new Date("2026-11-29T15:00:00Z");
    const monday = { id: 3, date: "2026-11-30", ...windowsFromHours("2026-11-30", DEFAULT_HOURS), earlyClosesAt: bogotaInstant("2026-11-29", "20:00") };
    const { ports } = fakePorts({ days: [monday] });
    await expect(createTurnCommands(ports, () => SUNDAY).closeReceptionNow(admin)).rejects.toThrow(/No hay un horario de pedidos abierto/);
  });
  it("refuses when nothing is open, and an enturner", async () => {
    const { ports } = fakePorts({ days: [DAY, NEXT] });
    await expect(createTurnCommands(ports, () => AFTER).closeReceptionNow(admin)).rejects.toThrow(/No hay un horario de pedidos abierto/);
    await expect(createTurnCommands(ports, () => OPEN).closeReceptionNow(enturner)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("ensureNextDay", () => {
  // Friday 2026-11-27 10:00 Bogotá: the next jornada is Saturday 11-28.
  it("creates the next jornada copying the hours of the latest one", async () => {
    const custom = { ...DAY, earlyOpensAt: new Date("2026-11-26T13:30:00Z"), earlyClosesAt: new Date("2026-11-26T21:00:00Z"), dayWindowEnabled: false };
    const { ports, calls } = fakePorts({ days: [custom] });
    const day = await createTurnCommands(ports, () => OPEN).ensureNextDay();
    expect(day.date).toBe("2026-11-28");
    expect(calls.insertedDays).toEqual([
      {
        date: "2026-11-28",
        createdBy: null,
        ...windowsFromHours("2026-11-28", { earlyOpensTime: "08:30", earlyClosesTime: "16:00", opensTime: "07:00", closesTime: "17:00", dayWindowEnabled: false }),
      },
    ]);
  });
  it("uses 07:00 - 17:00 the day before and 06:00 - 18:00 when there is no jornada at all", async () => {
    const { ports, calls } = fakePorts({ days: [] });
    await createTurnCommands(ports, () => OPEN).ensureNextDay();
    expect(calls.insertedDays).toEqual([{ date: "2026-11-28", createdBy: null, ...windowsFromHours("2026-11-28", DEFAULT_HOURS) }]);
  });
  it("skips Sunday: on Saturday it creates Monday, whose anticipada window is on Saturday", async () => {
    const SATURDAY = new Date("2026-11-28T15:00:00Z");
    const { ports, calls } = fakePorts();
    const day = await createTurnCommands(ports, () => SATURDAY).ensureNextDay();
    expect(day.date).toBe("2026-11-30");
    expect(day.earlyOpensAt.toISOString()).toBe("2026-11-28T12:00:00.000Z");
    expect(calls.insertedDays).toHaveLength(1);
  });
  it("is idempotent: an existing jornada is reused and nothing is written", async () => {
    const tomorrow = { ...DAY, id: 7, date: "2026-11-28" };
    const { ports, calls } = fakePorts({ days: [DAY, tomorrow] });
    expect(await createTurnCommands(ports, () => OPEN).ensureNextDay()).toEqual(tomorrow);
    expect(calls.insertedDays).toEqual([]);
  });
  it("reuses the jornada another request created at the same time (insert conflict)", async () => {
    const racing = { ...DAY, id: 8, date: "2026-11-28" };
    const { ports } = fakePorts();
    let reads = 0;
    const racingPorts: TurnPorts = {
      ...ports,
      findDayByDate: async (date) => (date === "2026-11-28" ? (reads++ === 0 ? null : racing) : ports.findDayByDate(date)),
      insertDayIfAbsent: async () => null,
    };
    expect(await createTurnCommands(racingPorts, () => OPEN).ensureNextDay()).toEqual(racing);
  });
});

describe("enturn (create a request)", () => {
  const stopInput = { destination: " Finca La Esperanza ", weightKg: 4200, remissionNumber: "CEM-320", filePath: FILE };
  const input = { date: "2026-11-27", neededTime: "08:30", stops: [stopInput] };
  // 08:30 Bogotá on 2026-11-27 is 13:30Z.
  const NEEDED = new Date("2026-11-27T13:30:00Z");

  it("creates a pendiente request while open: tons, needed instant in Bogotá time, and its stop with file and remission", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(enturner, input);
    expect(calls.inserted).toEqual([
      {
        turnDayId: 1,
        neededAt: NEEDED,
        notes: null,
        createdBy: "e1",
        origin: "del_dia",
        stops: [
          { position: 1, remissionNumber: "CEM-320", destination: "Finca La Esperanza", mapsUrl: null, weightTons: 4.2, filePath: FILE, clientLocationId: null, companyPointId: null },
        ],
      },
    ]);
  });
  it("creates the stops in the order given, numbered from 1, each with its own remission, address and weight", async () => {
    const { ports, calls } = fakePorts();
    const stops = [
      { destination: "Calle 1", weightKg: 1000, remissionNumber: "CEM-1", filePath: FILE },
      { destination: "Calle 2", weightKg: 2500, remissionNumber: "CEM-2", filePath: FILE_2 },
      { destination: "Calle 3", weightKg: 500, remissionNumber: null, filePath: FILE_3 },
    ];
    await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, stops });
    const saved = calls.inserted[0].stops as Array<Record<string, unknown>>;
    expect(saved.map((s) => [s.position, s.destination, s.weightTons, s.remissionNumber])).toEqual([
      [1, "Calle 1", 1, "CEM-1"],
      [2, "Calle 2", 2.5, "CEM-2"],
      [3, "Calle 3", 0.5, null],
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
  it("creates a stop with its file but no remission number", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, stops: [{ ...stopInput, remissionNumber: null }] });
    expect((calls.inserted[0].stops as unknown[])[0]).toMatchObject({ remissionNumber: null, filePath: FILE });
  });
  it("refuses a stop without its remission file, whoever creates it", async () => {
    const { ports, calls } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    const stops = [{ ...stopInput, filePath: FILE }, { ...stopInput, remissionNumber: null, filePath: null }];
    await expect(commands.enturn(enturner, { ...input, stops })).rejects.toThrow("Cada parada necesita su remisión (PDF o foto).");
    await expect(commands.enturn(admin, { ...input, stops })).rejects.toThrow("Cada parada necesita su remisión (PDF o foto).");
    expect(calls.inserted).toHaveLength(0);
  });
  it("creates one without an hour: neededAt stays null", async () => {
    const { ports, calls } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await commands.enturn(enturner, { ...input, neededTime: null });
    await commands.enturn(enturner, { ...input, neededTime: "" });
    expect(calls.inserted.map((i) => i.neededAt)).toEqual([null, null]);
  });
  it("rounds each weight to tons with three decimals", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, stops: [{ ...stopInput, weightKg: 12345 }] });
    expect((calls.inserted[0].stops as unknown[])[0]).toMatchObject({ weightTons: 12.345 });
  });
  it("keeps the Google Maps link pasted on a stop, trimmed, and refuses one that is not from Maps", async () => {
    const { ports, calls } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await commands.enturn(enturner, { ...input, stops: [{ ...stopInput, mapsUrl: " https://maps.app.goo.gl/AbC123 " }] });
    expect((calls.inserted[0].stops as unknown[])[0]).toMatchObject({ mapsUrl: "https://maps.app.goo.gl/AbC123" });
    await commands.enturn(enturner, { ...input, stops: [{ ...stopInput, mapsUrl: "  " }] });
    expect((calls.inserted[1].stops as unknown[])[0]).toMatchObject({ mapsUrl: null });
    for (const mapsUrl of ["javascript:alert(1)", "https://example.com/finca", "no es un enlace"]) {
      await expect(commands.enturn(enturner, { ...input, stops: [{ ...stopInput, mapsUrl }] })).rejects.toThrow("El enlace de Google Maps no es válido.");
    }
  });
  it("refuses no stops, too many stops, a blank address, a bad hour and a bad weight", async () => {
    const { ports } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.enturn(enturner, { ...input, stops: [] })).rejects.toThrow("Agrega al menos una parada.");
    const many = Array.from({ length: 10 }, (_, i) => ({ ...stopInput, remissionNumber: `CEM-${i}` }));
    await expect(commands.enturn(enturner, { ...input, stops: many })).rejects.toThrow(/hasta 9 paradas/);
    await expect(commands.enturn(enturner, { ...input, stops: [{ ...stopInput, destination: "  " }] })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.enturn(enturner, { ...input, neededTime: "8:30pm" })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.enturn(enturner, { ...input, stops: [{ ...stopInput, weightKg: 0 }] })).rejects.toBeInstanceOf(TurnError);
    await expect(commands.enturn(enturner, { ...input, stops: [{ ...stopInput, weightKg: 100_001 }] })).rejects.toBeInstanceOf(TurnError);
  });
  it("refuses a file path that is not a turn file", async () => {
    const { ports } = fakePorts();
    await expect(
      createTurnCommands(ports, () => OPEN).enturn(enturner, {
        ...input,
        stops: [{ ...stopInput, filePath: "recibos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf" }],
      }),
    ).rejects.toBeInstanceOf(TurnError);
  });
  it("stores the origin of the window it was made in: anticipada in the early window, del_dia in the same-day one", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => EARLY).enturn(enturner, input);
    await createTurnCommands(ports, () => OPEN).enturn(enturner, input);
    expect(calls.inserted.map((i) => i.origin)).toEqual(["anticipada", "del_dia"]);
  });
  it("gives an admin the origin by the date: anticipada before the jornada's day in Bogotá, del_dia from it", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => new Date("2026-11-26T23:00:00Z")).enturn(admin, input);
    await createTurnCommands(ports, () => new Date("2026-11-27T05:00:00Z")).enturn(admin, input);
    await createTurnCommands(ports, () => AFTER).enturn(admin, input);
    expect(calls.inserted.map((i) => i.origin)).toEqual(["anticipada", "del_dia", "del_dia"]);
  });
  it("refuses an enturner on a jornada whose open window is not its own: the same-day one switched off", async () => {
    const { ports } = fakePorts({ days: [{ ...DAY, dayWindowEnabled: false }] });
    await expect(createTurnCommands(ports, () => OPEN).enturn(enturner, input)).rejects.toThrow("Ya no se reciben pedidos.");
  });
  it("lets an enturner edit and cancel her own pendiente request from the early window too", async () => {
    const { ports, calls } = fakePorts({ turns: [turn({ id: 1 })] });
    await createTurnCommands(ports, () => EARLY).cancel(enturner, 1);
    expect(calls.transitions).toHaveLength(1);
  });
  describe("her own request on a freely booked date (after the next working day)", () => {
    // Friday 11-27 is today: Monday 11-30 is free, Saturday 11-28 is the next working day.
    const MONDAY_DAY: TurnDayRecord = { ...DAY, id: 5, date: "2026-11-30", earlyOpensAt: new Date("2026-11-28T12:00:00Z"), earlyClosesAt: new Date("2026-11-28T22:00:00Z"), dayWindowEnabled: true };
    const SATURDAY_EVENING = new Date("2026-11-28T23:00:00Z"); // Monday is the next working day and its early window is closed
    const seeded = () => fakePorts({ days: [DAY, MONDAY_DAY], turns: [turn({ id: 1, turnDayId: 5 })] });

    it("lets an enturner cancel it at any hour", async () => {
      for (const now of [BEFORE, OPEN, AFTER]) {
        const { ports, calls } = seeded();
        await createTurnCommands(ports, () => now).cancel(enturner, 1);
        expect(calls.transitions).toHaveLength(1);
      }
    });
    it("lets an enturner edit it at any hour", async () => {
      const { ports, calls } = seeded();
      await createTurnCommands(ports, () => AFTER).updateTurn(enturner, 1, { neededTime: "10:00", stops: [{ id: 11, destination: " Obra ", weightKg: 1500, remissionNumber: "CEM-5", filePath: null }] });
      expect(calls.edits).toHaveLength(1);
    });
    it("applies the window again once the date becomes the next working day", async () => {
      const { ports, calls } = seeded();
      await expect(createTurnCommands(ports, () => SATURDAY_EVENING).cancel(enturner, 1)).rejects.toBeInstanceOf(ForbiddenError);
      expect(calls.transitions).toEqual([]);
    });
    it("is not open to another enturner", async () => {
      const { ports } = seeded();
      await expect(createTurnCommands(ports, () => OPEN).cancel({ ...enturner, userId: "e2" }, 1)).rejects.toBeInstanceOf(ForbiddenError);
    });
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
  it("fails on today's or the next working day's jornada when it does not exist", async () => {
    const { ports, calls } = fakePorts({ days: [] });
    await expect(createTurnCommands(ports, () => OPEN).enturn(admin, input)).rejects.toBeInstanceOf(TurnError);
    await expect(createTurnCommands(ports, () => OPEN).enturn(admin, { ...input, date: "2026-11-28" })).rejects.toBeInstanceOf(TurnError);
    expect(calls.insertedDays).toEqual([]);
  });

  describe("a date after the next working day (booked freely)", () => {
    // Friday 2026-11-27 is today, Saturday 11-28 the next working day: Monday 11-30 on is free (Sunday skipped).
    const MONDAY = "2026-11-30";
    const free = { ...input, date: MONDAY };

    it("creates the jornada on demand copying the hours of the latest one, with its early window on the previous working day", async () => {
      const custom = { ...DAY, earlyOpensAt: new Date("2026-11-26T13:30:00Z"), earlyClosesAt: new Date("2026-11-26T21:00:00Z"), dayWindowEnabled: false };
      const { ports, calls } = fakePorts({ days: [custom] });
      await createTurnCommands(ports, () => OPEN).enturn(enturner, free);
      const hours = { earlyOpensTime: "08:30", earlyClosesTime: "16:00", opensTime: "07:00", closesTime: "17:00", dayWindowEnabled: false };
      expect(calls.insertedDays).toEqual([{ date: MONDAY, createdBy: null, ...windowsFromHours(MONDAY, hours) }]);
      expect((calls.insertedDays[0] as JornadaWindows).earlyOpensAt.toISOString()).toBe("2026-11-28T13:30:00.000Z");
      expect(calls.inserted).toHaveLength(1);
      expect(calls.inserted[0]).toMatchObject({ turnDayId: 100, origin: "anticipada", createdBy: "e1" });
    });
    it("lets an enturner and an admin do it at any hour", async () => {
      for (const now of [BEFORE, OPEN, AFTER]) {
        const { ports, calls } = fakePorts();
        await createTurnCommands(ports, () => now).enturn(enturner, free);
        await createTurnCommands(ports, () => now).enturn(admin, free);
        expect(calls.inserted.map((i) => i.origin)).toEqual(["anticipada", "anticipada"]);
      }
    });
    it("reuses an existing jornada of that date without writing another", async () => {
      const monday: TurnDayRecord = { ...DAY, id: 5, date: MONDAY };
      const { ports, calls } = fakePorts({ days: [DAY, monday] });
      await createTurnCommands(ports, () => AFTER).enturn(enturner, free);
      expect(calls.insertedDays).toEqual([]);
      expect(calls.inserted[0]).toMatchObject({ turnDayId: 5, origin: "anticipada" });
    });
    it("falls back to the jornada another request created at the same time (insert conflict)", async () => {
      const racing: TurnDayRecord = { ...DAY, id: 8, date: MONDAY };
      const { ports, calls } = fakePorts();
      let reads = 0;
      const racingPorts: TurnPorts = {
        ...ports,
        findDayByDate: async (date) => (date === MONDAY ? (reads++ === 0 ? null : racing) : ports.findDayByDate(date)),
        insertDayIfAbsent: async () => null,
      };
      await createTurnCommands(racingPorts, () => OPEN).enturn(enturner, free);
      expect(calls.inserted[0]).toMatchObject({ turnDayId: 8 });
    });
    it("accepts exactly today + 30 days", async () => {
      const { ports, calls } = fakePorts();
      await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, date: "2026-12-26" });
      expect(calls.inserted).toHaveLength(1);
    });
    it("still refuses a user without a flag", async () => {
      const { ports, calls } = fakePorts();
      await expect(createTurnCommands(ports, () => OPEN).enturn(nobody, free)).rejects.toBeInstanceOf(ForbiddenError);
      expect(calls.insertedDays).toEqual([]);
    });
  });

  describe("dates nobody may enturn on", () => {
    it.each([
      ["a past date", "2026-11-26", /ya pasó/],
      ["a Sunday", "2026-11-29", /domingo/i],
      ["a date 31 days ahead", "2026-12-28", /30 días/],
      ["something that is not a date", "mañana", /no es válida/],
    ])("refuses %s, for an admin too, without creating anything", async (_name, date, message) => {
      for (const actor of [enturner, admin]) {
        const { ports, calls } = fakePorts();
        await expect(createTurnCommands(ports, () => OPEN).enturn(actor, { ...input, date })).rejects.toThrow(message);
        expect(calls.inserted).toEqual([]);
        expect(calls.insertedDays).toEqual([]);
      }
    });
  });

  describe("one remission per live stop", () => {
    it.each<TurnStatus>(["pendiente", "asignado", "en_camino", "cumplido", "no_cumplido"])("refuses a remission already used by a %s request", async (status) => {
      const { ports, calls } = fakePorts({ turns: [turn({ id: 7, status, remissionNumber: "CEM-320", vehicleId: status === "pendiente" ? null : 5 })] });
      await expect(createTurnCommands(ports, () => OPEN).enturn(enturner, input)).rejects.toThrow(/CEM-320/);
      expect(calls.inserted).toHaveLength(0);
    });
    it("refuses a remission held by any stop of another request", async () => {
      const other = turn({ id: 7, stops: [stop(71, { destination: "A" }), stop(72, { position: 2, remissionNumber: "CEM-320" })] });
      const { ports } = fakePorts({ turns: [other] });
      await expect(createTurnCommands(ports, () => OPEN).enturn(enturner, input)).rejects.toThrow(/CEM-320/);
    });
    it("allows it again after the other request was cancelled", async () => {
      const { ports, calls } = fakePorts({ turns: [turn({ id: 7, status: "cancelado", remissionNumber: "CEM-320" })] });
      await createTurnCommands(ports, () => OPEN).enturn(enturner, input);
      expect(calls.inserted).toHaveLength(1);
    });
    it("does not check a stop without a number", async () => {
      const { ports, calls } = fakePorts({ turns: [turn({ id: 7, remissionNumber: "CEM-320" })] });
      await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, stops: [{ ...stopInput, remissionNumber: null }] });
      expect(calls.inserted).toHaveLength(1);
    });
    it("refuses the same number on two stops of the request", async () => {
      const { ports, calls } = fakePorts();
      const stops = [stopInput, { ...stopInput, destination: "Otra", remissionNumber: "cem - 320" }];
      await expect(createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, stops })).rejects.toThrow(/CEM-320.*repetida/);
      expect(calls.inserted).toHaveLength(0);
    });
  });

  describe("a user that requires the client catalog", () => {
    const linked = { destination: "Calle ignorada", weightKg: 4200, remissionNumber: "CEM-320", filePath: FILE, clientLocationId: 9 };

    it("links every stop to a finca and keeps no address of its own", async () => {
      const { ports, calls } = fakePorts();
      await createTurnCommands(ports, () => OPEN).enturn(cataloger, { ...input, stops: [linked, { ...linked, remissionNumber: "CEM-321", clientLocationId: 10 }] });
      const saved = calls.inserted[0].stops as Array<Record<string, unknown>>;
      expect(saved.map((s) => [s.clientLocationId, s.destination])).toEqual([
        [9, null],
        [10, null],
      ]);
    });
    it("refuses a stop without client and finca", async () => {
      const { ports, calls } = fakePorts();
      const commands = createTurnCommands(ports, () => OPEN);
      await expect(commands.enturn(cataloger, { ...input, stops: [linked, { ...linked, remissionNumber: "CEM-321", clientLocationId: null }] })).rejects.toThrow(
        "Cada parada necesita un cliente y una finca del catálogo.",
      );
      expect(calls.inserted).toHaveLength(0);
    });
    it("refuses a finca that is not in the catalog (any more)", async () => {
      const { ports } = fakePorts();
      await expect(createTurnCommands(ports, () => OPEN).enturn(cataloger, { ...input, stops: [{ ...linked, clientLocationId: 77 }] })).rejects.toThrow(/La finca ya no existe/);
    });
    it("refuses a finca without a Google Maps link", async () => {
      const { ports, calls } = fakePorts({ locationsWithoutMaps: [10] });
      const commands = createTurnCommands(ports, () => OPEN);
      await expect(commands.enturn(cataloger, { ...input, stops: [linked, { ...linked, remissionNumber: "CEM-321", clientLocationId: 10 }] })).rejects.toThrow(
        'La finca "Finca 10" no tiene enlace de Google Maps. Agrégalo en Clientes antes de enturnar.',
      );
      expect(calls.inserted).toHaveLength(0);
    });
    it("does not need the address of a linked stop", async () => {
      const { ports, calls } = fakePorts();
      await createTurnCommands(ports, () => OPEN).enturn(cataloger, { ...input, stops: [{ ...linked, destination: null }] });
      expect(calls.inserted).toHaveLength(1);
    });
    it("a user without the flag types the address and may link none", async () => {
      const { ports, calls } = fakePorts();
      await createTurnCommands(ports, () => OPEN).enturn(enturner, input);
      expect((calls.inserted[0].stops as unknown[])[0]).toMatchObject({ clientLocationId: null, destination: "Finca La Esperanza" });
    });
  });
});

describe("company points on a new request", () => {
  const PUNTO_WITH_ROW = "11111111-1111-4111-8111-111111111111";
  const PUNTO_NEW = "22222222-2222-4222-8222-222222222222";
  const base = { destination: "", weightKg: 4200, remissionNumber: "CUB-550", filePath: FILE };
  const input = { date: "2026-11-27", neededTime: "", stops: [{ ...base, puntoId: PUNTO_WITH_ROW }] };
  const savedStops = (calls: { inserted: Array<Record<string, unknown>> }) => calls.inserted[0].stops as Array<Record<string, unknown>>;

  it("links a stop to a public punto that already has a row, keeping no address", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(pointer, input);
    expect(savedStops(calls)[0]).toMatchObject({ companyPointId: 4, clientLocationId: null, destination: null });
  });
  it("creates the row of a public punto the first time it is picked", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(pointer, { ...input, stops: [{ ...base, puntoId: PUNTO_NEW }] });
    expect(calls.ensured).toEqual([{ puntoId: PUNTO_NEW, createdBy: "e1" }]);
    expect(savedStops(calls)[0]).toMatchObject({ companyPointId: 500 });
  });
  it("links an own point by its id", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(pointer, { ...input, stops: [{ ...base, companyPointId: 5 }] });
    expect(savedStops(calls)[0]).toMatchObject({ companyPointId: 5 });
    expect(calls.ensured).toEqual([]);
  });
  it("requires a point on every stop of a user that needs it, and does not accept an address instead", async () => {
    const { ports, calls } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.enturn(pointer, { ...input, stops: [{ ...base, destination: "Calle 1" }] })).rejects.toThrow("Cada parada necesita un punto de la empresa.");
    await expect(commands.enturn(pointer, { ...input, stops: [{ ...base, puntoId: PUNTO_WITH_ROW }, { ...base, remissionNumber: "CUB-551" }] })).rejects.toThrow(
      "Cada parada necesita un punto de la empresa.",
    );
    expect(calls.inserted).toHaveLength(0);
  });
  it("refuses a point that does not exist (any more)", async () => {
    const { ports } = fakePorts();
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.enturn(pointer, { ...input, stops: [{ ...base, companyPointId: 77 }] })).rejects.toThrow(/El punto ya no existe/);
    await expect(commands.enturn(pointer, { ...input, stops: [{ ...base, puntoId: "33333333-3333-4333-8333-333333333333" }] })).rejects.toThrow(/El punto ya no existe/);
  });
  it("links at most one of finca and point", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).enturn(pointer, { ...input, stops: [{ ...base, companyPointId: 5, clientLocationId: 9 }] })).rejects.toThrow(
      "Una parada solo puede tener una finca o un punto.",
    );
  });
  it("a user without the flag is not forced to pick a point", async () => {
    const { ports, calls } = fakePorts();
    await createTurnCommands(ports, () => OPEN).enturn(enturner, { ...input, stops: [{ ...base, destination: "Calle 1" }] });
    expect(savedStops(calls)[0]).toMatchObject({ companyPointId: null, destination: "Calle 1" });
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
  it("does not count the request being edited as the holder", async () => {
    const { ports } = fakePorts({ turns: [turn({ id: 7, remissionNumber: "CEM-320" })] });
    const commands = createTurnCommands(ports, () => OPEN);
    expect(await commands.isRemissionTaken(enturner, "CEM-320", 7)).toEqual({ number: "CEM-320", taken: false });
    expect(await commands.isRemissionTaken(enturner, "CEM-320", 8)).toEqual({ number: "CEM-320", taken: true });
  });
  it("refuses a user without a flag", async () => {
    const { ports } = fakePorts();
    await expect(createTurnCommands(ports, () => OPEN).isRemissionTaken(nobody, "CEM-1")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("updateTurn", () => {
  const three = (over: Partial<TurnRecord> = {}) =>
    turn({
      id: 1,
      stops: [
        stop(11, { position: 1, remissionNumber: "CEM-1", destination: "Calle 1", weightTons: 1 }),
        stop(12, { position: 2, remissionNumber: "CEM-2", destination: "Calle 2", weightTons: 2 }),
        stop(13, { position: 3, remissionNumber: null, destination: "Calle 3", weightTons: 3 }),
      ],
      ...over,
    });
  /** The edit of an existing stop as the form sends it: unchanged unless overridden. */
  const keep = (id: number, destination: string, weightKg: number, remissionNumber: string | null = null) => ({ id, destination, weightKg, remissionNumber, filePath: null as string | null });
  const unchanged = [keep(11, "Calle 1", 1000, "CEM-1"), keep(12, "Calle 2", 2000, "CEM-2"), keep(13, "Calle 3", 3000)];
  const fields = { neededTime: "10:00" };
  const queue = [turn({ id: 1 }), turn({ id: 2, createdBy: "e2" }), assigned(3, 5), turn({ id: 4, remissionNumber: "CEM-9" }), turn({ id: 5, status: "cumplido", vehicleId: 5 }), three({ id: 6 })];
  // The stop of turn 1 is 11; the stops of the others follow the same id * 10 + 1 rule, three() uses 11..13 on turn 6.
  const oneStop = (turnId: number) => keep(turnId * 10 + 1, " Obra ", 1500, "CEM-5");

  it("lets an enturner edit her own pending request while open: hour, note and the stop", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, { ...fields, stops: [oneStop(1)] });
    expect(calls.edits).toHaveLength(1);
    expect(calls.edits[0]).toMatchObject({ id: 1, expected: "pendiente" });
    expect(calls.edits[0].edit.fields).toEqual({ neededAt: new Date("2026-11-27T15:00:00Z"), notes: null });
    expect(calls.edits[0].edit.cancellation).toBeNull();
    expect(calls.edits[0].edit.stops).toEqual([
      {
        id: 11,
        position: 1,
        status: "activa",
        remissionNumber: "CEM-5",
        destination: "Obra",
        mapsUrl: null,
        weightTons: 1.5,
        filePath: null,
        clientLocationId: null,
        companyPointId: null,
        cancelledAt: null,
        cancelledBy: null,
      },
    ]);
  });
  it("saves the edited note trimmed, clears it when blank and refuses a long one", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await commands.updateTurn(enturner, 1, { ...fields, notes: " Portón azul ", stops: [oneStop(1)] });
    await commands.updateTurn(enturner, 1, { ...fields, notes: "", stops: [oneStop(1)] });
    expect(calls.edits.map((e) => e.edit.fields?.notes)).toEqual(["Portón azul", null]);
    await expect(commands.updateTurn(enturner, 1, { ...fields, notes: "x".repeat(501), stops: [oneStop(1)] })).rejects.toThrow("La observación es demasiado larga.");
  });
  it("clears the hour when it is edited to blank", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, { neededTime: null, stops: [oneStop(1)] });
    expect(calls.edits[0].edit.fields).toMatchObject({ neededAt: null });
  });
  it("refuses an enturner on another's request, an assigned one or a closed window", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.updateTurn(enturner, 2, { ...fields, stops: [oneStop(2)] })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.updateTurn(enturner, 3, { ...fields, stops: [oneStop(3)] })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createTurnCommands(ports, () => AFTER).updateTurn(enturner, 1, { ...fields, stops: [oneStop(1)] })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("lets an admin edit an assigned request any time", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => AFTER).updateTurn(admin, 3, { ...fields, stops: [oneStop(3)] });
    expect(calls.edits).toHaveLength(1);
    expect(calls.edits[0].expected).toBe("asignado");
  });
  describe("date", () => {
    // OPEN is Friday 2026-11-27: Monday 2026-11-30 is booked freely (its jornada is created on demand); Saturday is the next working day.
    const MONDAY = "2026-11-30";
    it("lets an admin move an assigned request to a free future date: the jornada is created, the vehicle stays and the hour is read on the new day", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, date: MONDAY, stops: [oneStop(3)] });
      expect(calls.insertedDays).toHaveLength(1);
      expect(calls.edits[0].expected).toBe("asignado");
      expect(calls.edits[0].edit.fields).toEqual({ neededAt: bogotaInstant(MONDAY, "10:00"), notes: null, turnDayId: 100 });
      expect(calls.edits[0].edit.cancellation).toBeNull();
    });
    it("moves to the existing jornada of the next working day", async () => {
      const { ports, calls } = fakePorts({ days: [DAY, NEXT], turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 1, { ...fields, date: "2026-11-28", stops: [oneStop(1)] });
      expect(calls.insertedDays).toHaveLength(0);
      expect(calls.edits[0].edit.fields).toMatchObject({ turnDayId: 2, neededAt: bogotaInstant("2026-11-28", "10:00") });
    });
    it("refuses the next working day when it has no jornada, as creating does", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 1, { ...fields, date: "2026-11-28", stops: [oneStop(1)] })).rejects.toThrow("Ese día no tiene horario de pedidos.");
      expect(calls.edits).toHaveLength(0);
    });
    it("refuses a Sunday, a past date and one more than 30 days ahead with the creation messages", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      const commands = createTurnCommands(ports, () => OPEN);
      const move = (date: string) => commands.updateTurn(admin, 1, { ...fields, date, stops: [oneStop(1)] });
      await expect(move("2026-11-29")).rejects.toThrow("No hay pedidos los domingos.");
      await expect(move("2026-11-26")).rejects.toThrow("Esa fecha ya pasó.");
      await expect(move("2026-12-28")).rejects.toThrow(/30 días/);
      await expect(move("30/11/2026")).rejects.toThrow("La fecha no es válida.");
      expect(calls.edits).toHaveLength(0);
      expect(calls.insertedDays).toHaveLength(0);
    });
    it("refuses an enturner who sends a different date, and accepts the same one", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      const commands = createTurnCommands(ports, () => OPEN);
      await expect(commands.updateTurn(enturner, 1, { ...fields, date: MONDAY, stops: [oneStop(1)] })).rejects.toBeInstanceOf(ForbiddenError);
      expect(calls.edits).toHaveLength(0);
      await commands.updateTurn(enturner, 1, { ...fields, date: "2026-11-27", stops: [oneStop(1)] });
      expect(calls.edits[0].edit.fields).toEqual({ neededAt: new Date("2026-11-27T15:00:00Z"), notes: null });
    });
    it("leaves the jornada alone when an admin sends the current date", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, date: "2026-11-27", stops: [oneStop(3)] });
      expect(calls.edits[0].edit.fields).not.toHaveProperty("turnDayId");
    });
    it("still refuses a finished request when the date changes", async () => {
      const { ports } = fakePorts({ turns: queue });
      await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 5, { ...fields, date: MONDAY, stops: [oneStop(5)] })).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
  it("refuses a finished request, even to an admin", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 5, { ...fields, stops: [oneStop(5)] })).rejects.toBeInstanceOf(ForbiddenError);
  });

  describe("stops", () => {
    it("reorders the stops: the order given is the new position", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, { ...fields, stops: [unchanged[2], unchanged[0], unchanged[1]] });
      expect(order(calls.edits[0].edit.stops)).toEqual([
        [13, 1, "activa"],
        [11, 2, "activa"],
        [12, 3, "activa"],
      ]);
    });
    it("edits the fields of a stop: address, weight, remission, Maps link and finca link", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      const edited = { ...unchanged[0], destination: " Calle 9 ", weightKg: 1250, remissionNumber: "cem - 7", mapsUrl: "https://maps.app.goo.gl/x" };
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, { ...fields, stops: [edited, unchanged[1], unchanged[2]] });
      expect(calls.edits[0].edit.stops[0]).toMatchObject({ id: 11, destination: "Calle 9", weightTons: 1.25, remissionNumber: "CEM-7", mapsUrl: "https://maps.app.goo.gl/x" });
    });
    it("keeps the stored file of a stop when the form leaves it out, and replaces it when it says so; removing it is refused", async () => {
      const t = turn({ id: 8, stops: [stop(81, { position: 1, filePath: FILE })] });
      const { ports, calls } = fakePorts({ turns: [t] });
      const commands = createTurnCommands(ports, () => OPEN);
      const base = { id: 81, destination: "A", weightKg: 4200, remissionNumber: null };
      await commands.updateTurn(enturner, 8, { ...fields, stops: [base] });
      await expect(commands.updateTurn(enturner, 8, { ...fields, stops: [{ ...base, filePath: null }] })).rejects.toThrow("Cada parada necesita su remisión (PDF o foto).");
      await expect(commands.updateTurn(admin, 8, { ...fields, stops: [{ ...base, filePath: null }] })).rejects.toThrow("Cada parada necesita su remisión (PDF o foto).");
      await commands.updateTurn(enturner, 8, { ...fields, stops: [{ ...base, filePath: FILE_2 }] });
      expect(calls.edits.map((e) => e.edit.stops[0].filePath)).toEqual([FILE, FILE_2]);
    });
    it("refuses adding a stop without a file, and lets a legacy saved stop without one stay that way", async () => {
      const t = turn({ id: 8, stops: [stop(81, { position: 1, filePath: null })] });
      const { ports, calls } = fakePorts({ turns: [t] });
      const commands = createTurnCommands(ports, () => OPEN);
      const legacy = { id: 81, destination: "A", weightKg: 4200, remissionNumber: null, filePath: null };
      const added = { id: null, destination: "B", weightKg: 1000, remissionNumber: null };
      await expect(commands.updateTurn(enturner, 8, { ...fields, stops: [legacy, { ...added, filePath: null }] })).rejects.toThrow("Cada parada necesita su remisión (PDF o foto).");
      expect(calls.edits).toHaveLength(0);
      await commands.updateTurn(enturner, 8, { ...fields, stops: [legacy, { ...added, filePath: FILE }] });
      expect(calls.edits[0].edit.stops.map((s) => s.filePath)).toEqual([null, FILE]);
    });
    it("adds a new stop at the end with the next position", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      const added = { id: null, destination: "Calle 4", weightKg: 800, remissionNumber: "CEM-4", filePath: FILE };
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, { ...fields, stops: [...unchanged, added] });
      const writes = calls.edits[0].edit.stops;
      expect(order(writes)).toEqual([
        [11, 1, "activa"],
        [12, 2, "activa"],
        [13, 3, "activa"],
        [null, 4, "activa"],
      ]);
      expect(writes[3]).toMatchObject({ destination: "Calle 4", weightTons: 0.8, filePath: FILE });
    });
    it("cancels a stop: it goes last, the others close up, and who and when are recorded", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, { ...fields, stops: [unchanged[0], { ...unchanged[1], cancelled: true }, unchanged[2]] });
      const { stops, cancellation } = calls.edits[0].edit;
      expect(order(stops)).toEqual([
        [11, 1, "activa"],
        [13, 2, "activa"],
        [12, 3, "cancelada"],
      ]);
      expect(stops[2]).toMatchObject({ cancelledAt: OPEN, cancelledBy: "e1", remissionNumber: "CEM-2" });
      expect(cancellation).toBeNull();
    });
    it("keeps the stops that were already cancelled where they are, untouched, even when the form does not send them", async () => {
      const earlier = new Date("2026-11-27T14:00:00Z");
      const t = turn({
        id: 8,
        stops: [stop(81, { position: 1, destination: "A" }), stop(82, { position: 2, destination: "B", status: "cancelada", cancelledAt: earlier, cancelledBy: "e9", remissionNumber: "CEM-8" })],
      });
      const { ports, calls } = fakePorts({ turns: [t] });
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 8, { ...fields, stops: [keep(81, "A", 4200)] });
      const writes = calls.edits[0].edit.stops;
      expect(order(writes)).toEqual([
        [81, 1, "activa"],
        [82, 2, "cancelada"],
      ]);
      expect(writes[1]).toMatchObject({ cancelledAt: earlier, cancelledBy: "e9", destination: "B", remissionNumber: "CEM-8" });
    });
    it("cancels the whole request when every stop is cancelled", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, { ...fields, stops: unchanged.map((s) => ({ ...s, cancelled: true })) });
      const { stops, cancellation } = calls.edits[0].edit;
      expect(stops.every((s) => s.status === "cancelada")).toBe(true);
      expect(cancellation).toMatchObject({ status: "cancelado", cancelledBy: "e1", cancelledAt: OPEN });
    });
    it("cannot cancel the whole request while it is on the road", async () => {
      const road = three({ id: 9, status: "en_camino", vehicleId: 5, departedAt: OPEN });
      const { ports, calls } = fakePorts({ turns: [road] });
      await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 9, { ...fields, stops: unchanged.map((s) => ({ ...s, cancelled: true })) })).rejects.toBeInstanceOf(TurnError);
      expect(calls.edits).toHaveLength(0);
    });
    it("refuses a stop that is not of the request, and one the form left out", async () => {
      const { ports } = fakePorts({ turns: queue });
      const commands = createTurnCommands(ports, () => OPEN);
      await expect(commands.updateTurn(enturner, 6, { ...fields, stops: [...unchanged, keep(99, "Otra", 1000)] })).rejects.toBeInstanceOf(TurnError);
      await expect(commands.updateTurn(enturner, 6, { ...fields, stops: [unchanged[0], unchanged[1]] })).rejects.toThrow(/cambió/);
    });
    it("refuses a request that would end with more stops than a route allows", async () => {
      const { ports } = fakePorts({ turns: queue });
      const added = Array.from({ length: 7 }, (_, i) => ({ id: null, destination: `Calle ${i + 4}`, weightKg: 100, remissionNumber: null, filePath: FILE }));
      await expect(createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, { ...fields, stops: [...unchanged, ...added] })).rejects.toThrow(/hasta 9 paradas/);
    });
  });

  describe("remissions", () => {
    it("refuses a number that another live request uses, but not its own, even swapped between two stops", async () => {
      const { ports, calls } = fakePorts({ turns: [...queue, turn({ id: 20, remissionNumber: "CEM-77" })] });
      const commands = createTurnCommands(ports, () => OPEN);
      await expect(commands.updateTurn(enturner, 6, { ...fields, stops: [{ ...unchanged[0], remissionNumber: "CEM-77" }, unchanged[1], unchanged[2]] })).rejects.toThrow(/CEM-77/);
      await commands.updateTurn(enturner, 6, { ...fields, stops: [{ ...unchanged[0], remissionNumber: "CEM-2" }, { ...unchanged[1], remissionNumber: "CEM-1" }, unchanged[2]] });
      expect(calls.edits).toHaveLength(1);
    });
    it("refuses the same number on two stops of the request", async () => {
      const { ports } = fakePorts({ turns: queue });
      await expect(
        createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, { ...fields, stops: [{ ...unchanged[0], remissionNumber: "CEM-2" }, unchanged[1], unchanged[2]] }),
      ).rejects.toThrow(/repetida/);
    });
    it("does not count a cancelled stop: its number is free again", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 6, {
        ...fields,
        stops: [{ ...unchanged[0], remissionNumber: "CEM-2" }, { ...unchanged[1], cancelled: true }, unchanged[2]],
      });
      expect(calls.edits).toHaveLength(1);
    });
  });

  describe("client catalog", () => {
    const sandra = (extra: Partial<TurnRecord> = {}) =>
      turn({ id: 10, creatorRequiresClientLocation: true, stops: [stop(101, { destination: null, clientLocationId: 9 })], ...extra });
    const linked = { id: 101, destination: null, weightKg: 4200, remissionNumber: null, filePath: null, clientLocationId: 9 };

    it("requires a finca on every stop of a request of a user that needs it, whoever edits", async () => {
      const { ports } = fakePorts({ turns: [sandra()] });
      const commands = createTurnCommands(ports, () => OPEN);
      await expect(commands.updateTurn(admin, 10, { ...fields, stops: [{ ...linked, clientLocationId: null, destination: "Calle 1" }] })).rejects.toThrow(
        "Cada parada necesita un cliente y una finca del catálogo.",
      );
      await expect(commands.updateTurn(admin, 10, { ...fields, stops: [{ ...linked, clientLocationId: 77 }] })).rejects.toThrow(/La finca ya no existe/);
    });
    it("keeps the link and drops the address when it is valid", async () => {
      const { ports, calls } = fakePorts({ turns: [sandra()] });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 10, { ...fields, stops: [{ ...linked, clientLocationId: 10 }] });
      expect(calls.edits[0].edit.stops[0]).toMatchObject({ clientLocationId: 10, destination: null });
    });
    it("does not require it on a request of a user without the flag", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, { ...fields, stops: [oneStop(1)] });
      expect(calls.edits).toHaveLength(1);
    });
  });

  describe("company points", () => {
    const yohana = (extra: Partial<TurnRecord> = {}) =>
      turn({ id: 10, creatorRequiresCompanyPoint: true, stops: [stop(101, { destination: null, companyPointId: 4 })], ...extra });
    const atPoint = { id: 101, destination: null, weightKg: 4200, remissionNumber: null, filePath: null, companyPointId: 4 };

    it("requires a point on every stop of a request of a user that needs it, whoever edits", async () => {
      const { ports } = fakePorts({ turns: [yohana()] });
      const commands = createTurnCommands(ports, () => OPEN);
      await expect(commands.updateTurn(admin, 10, { ...fields, stops: [{ ...atPoint, companyPointId: null, destination: "Calle 1" }] })).rejects.toThrow(
        "Cada parada necesita un punto de la empresa.",
      );
      await expect(commands.updateTurn(admin, 10, { ...fields, stops: [{ ...atPoint, companyPointId: 77 }] })).rejects.toThrow(/El punto ya no existe/);
    });
    it("changes the point and keeps no address", async () => {
      const { ports, calls } = fakePorts({ turns: [yohana()] });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 10, { ...fields, stops: [{ ...atPoint, companyPointId: 5 }] });
      expect(calls.edits[0].edit.stops[0]).toMatchObject({ companyPointId: 5, clientLocationId: null, destination: null });
    });
    it("resolves a public punto picked in the edit, with the editor as creator of its row", async () => {
      const { ports, calls } = fakePorts({ turns: [yohana()] });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 10, {
        ...fields,
        stops: [{ ...atPoint, companyPointId: null, puntoId: "22222222-2222-4222-8222-222222222222" }],
      });
      expect(calls.ensured).toEqual([{ puntoId: "22222222-2222-4222-8222-222222222222", createdBy: "admin" }]);
      expect(calls.edits[0].edit.stops[0]).toMatchObject({ companyPointId: 500 });
    });
    it("leaves a stop that keeps its point as it was", async () => {
      const { ports, calls } = fakePorts({ turns: [yohana()] });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 10, { ...fields, stops: [atPoint] });
      expect(calls.edits[0].edit.stops[0]).toMatchObject({ companyPointId: 4, destination: null });
    });
  });

  describe("capacity of an assigned request", () => {
    // Vehicle 5 (20 t) has request 3 (4.2 t) and two other trips: each trip is checked on its own against 20 t.
    const onRoad = [turn({ id: 1 }), assigned(2, 5), assigned(3, 5), assigned(4, 5, "en_camino", { departedAt: OPEN })];
    const edit3 = (weightKg: number, extra: Array<Omit<ReturnType<typeof keep>, "id"> & { id: number | null }> = []) => [keep(31, "Obra", weightKg), ...extra];

    it("rejects raising the weight above the capacity of the vehicle, whatever its other trips carry", async () => {
      const { ports, calls } = fakePorts({ turns: onRoad });
      await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, stops: edit3(20_500) })).rejects.toThrow(
        "El carro TRN-005 tiene capacidad de 20 t; faltan 0,5 t.",
      );
      expect(calls.edits).toHaveLength(0);
    });
    it("accepts a new weight within the capacity and sends the guard with the write", async () => {
      const { ports, calls } = fakePorts({ turns: onRoad });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, stops: edit3(20_000) });
      expect(calls.edits).toHaveLength(1);
      expect(calls.guards).toEqual([{ vehicleId: 5, turnDayId: 1, exceptTurnId: 3, requestTons: 20 }]);
    });
    it("rejects adding a stop that does not fit", async () => {
      const { ports, calls } = fakePorts({ turns: onRoad });
      const added = { id: null, destination: "Calle 4", weightKg: 17_000, remissionNumber: null, filePath: FILE };
      await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, stops: edit3(4200, [added]) })).rejects.toThrow(/faltan 1,2 t/);
      expect(calls.edits).toHaveLength(0);
    });
    it("counts only the active stops: cancelling one lowers the tons of the request", async () => {
      const t = assigned(3, 5, "asignado", { stops: [stop(31, { weightTons: 6 }), stop(32, { position: 2, weightTons: 6 })], weightTons: 12 });
      const { ports, calls } = fakePorts({ turns: [turn({ id: 1 }), assigned(2, 5), t] });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, stops: [keep(31, "Obra", 15_000), { ...keep(32, "Obra", 6000), cancelled: true }] });
      expect(calls.edits).toHaveLength(1);
    });
    it("always allows cancelling stops, even on a vehicle smaller than the request", async () => {
      const small = { 5: { status: "ACTIVE", capacity: 5 } };
      const t = assigned(3, 5, "asignado", { stops: [stop(31, { weightTons: 4 }), stop(32, { position: 2, weightTons: 4 })], weightTons: 8 });
      const { ports, calls } = fakePorts({ turns: [assigned(2, 5), t], vehicles: small });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, stops: [keep(31, "Obra", 4000), { ...keep(32, "Obra", 4000), cancelled: true }] });
      expect(calls.edits).toHaveLength(1);
      expect(calls.guards).toEqual([]);
      await createTurnCommands(ports, () => OPEN).cancelStop(admin, 3, 32);
      expect(calls.edits).toHaveLength(2);
    });
    it("lets a request on a vehicle smaller than it keep or lower its weight, but not raise it", async () => {
      const small = { 5: { status: "ACTIVE", capacity: 5 } };
      const { ports, calls } = fakePorts({ turns: [assigned(2, 5), assigned(3, 5)], vehicles: small });
      const commands = createTurnCommands(ports, () => OPEN);
      await commands.updateTurn(admin, 3, { ...fields, stops: edit3(4200) });
      await commands.updateTurn(admin, 3, { ...fields, stops: edit3(3000) });
      expect(calls.edits).toHaveLength(2);
      await expect(commands.updateTurn(admin, 3, { ...fields, stops: edit3(5100) })).rejects.toThrow(/faltan 0,1 t/);
    });
    it("does not check a pendiente request, that has no vehicle", async () => {
      const { ports, calls } = fakePorts({ turns: onRoad });
      await createTurnCommands(ports, () => OPEN).updateTurn(admin, 1, { ...fields, stops: [keep(11, "Obra", 90_000)] });
      expect(calls.edits).toHaveLength(1);
    });
    it("blocks the edit of a request whose vehicle has no capacity registered", async () => {
      const { ports } = fakePorts({ turns: [assigned(3, 8)] });
      await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 3, { ...fields, stops: edit3(5000) })).rejects.toThrow(/no tiene capacidad registrada/);
    });
  });

  it("writes only while the request keeps the status it was checked with", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, { ...fields, stops: [oneStop(1)] });
    expect(calls.edits.map((e) => e.expected)).toEqual(["pendiente"]);
  });
  it("refuses the edit when the request was assigned meanwhile", async () => {
    const { ports, failTransitions } = fakePorts({ turns: queue });
    failTransitions();
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(enturner, 1, { ...fields, stops: [oneStop(1)] })).rejects.toThrow(/cambió/);
  });
  it("validates the fields of every stop", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 1, { ...fields, stops: [{ ...oneStop(1), destination: "" }] })).rejects.toBeInstanceOf(TurnError);
  });
  it("fails on a request that does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).updateTurn(admin, 99, { ...fields, stops: [oneStop(1)] })).rejects.toBeInstanceOf(TurnError);
  });
});

describe("cancelStop", () => {
  const stops = () => [
    stop(11, { position: 1, remissionNumber: "CEM-1", destination: "Calle 1", weightTons: 1 }),
    stop(12, { position: 2, remissionNumber: "CEM-2", destination: "Calle 2", weightTons: 2 }),
    stop(13, { position: 3, destination: "Calle 3", weightTons: 3 }),
  ];
  const queue = [
    turn({ id: 1, stops: stops() }),
    turn({ id: 2, createdBy: "e2", stops: [stop(21)] }),
    assigned(3, 5, "asignado", { stops: stops().map((s) => ({ ...s, id: s.id + 100 })) }),
    turn({ id: 4, stops: [stop(41)] }),
    assigned(5, 5, "en_camino", { departedAt: OPEN, stops: [stop(51)] }),
    turn({ id: 6, stops: [stop(61), stop(62, { position: 2, status: "cancelada", cancelledAt: OPEN, cancelledBy: "e1" })] }),
  ];

  it("cancels one stop of her own pending request while open: it goes last and the request stays", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).cancelStop(enturner, 1, 12);
    expect(calls.transitions).toHaveLength(0);
    expect(calls.edits).toHaveLength(1);
    const { id, expected, edit } = calls.edits[0];
    expect([id, expected, edit.fields, edit.cancellation]).toEqual([1, "pendiente", null, null]);
    expect(order(edit.stops)).toEqual([
      [11, 1, "activa"],
      [13, 2, "activa"],
      [12, 3, "cancelada"],
    ]);
    expect(edit.stops[2]).toMatchObject({ cancelledAt: OPEN, cancelledBy: "e1", remissionNumber: "CEM-2", destination: "Calle 2", weightTons: 2 });
  });
  it("cancels the whole request when the stop is the last active one", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).cancelStop(enturner, 4, 41);
    expect(calls.edits).toHaveLength(0);
    expect(calls.transitions).toEqual([{ id: 4, expected: "pendiente", patch: expect.objectContaining({ status: "cancelado", cancelledBy: "e1", cancelledAt: OPEN }) }]);
  });
  it("lets an admin cancel a stop of an assigned request any time, keeping the vehicle", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => AFTER).cancelStop(admin, 3, 112);
    expect(calls.edits[0]).toMatchObject({ id: 3, expected: "asignado" });
    expect(calls.edits[0].edit.stops.find((s) => s.id === 112)).toMatchObject({ status: "cancelada", cancelledBy: "admin" });
  });
  it("refuses another user's request, an assigned one to an enturner, and a closed window", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.cancelStop(enturner, 2, 21)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.cancelStop(enturner, 3, 112)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createTurnCommands(ports, () => AFTER).cancelStop(enturner, 1, 12)).rejects.toBeInstanceOf(ForbiddenError);
    expect(calls.edits).toHaveLength(0);
  });
  it("refuses a stop that is not of the request or is cancelled already", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.cancelStop(enturner, 1, 99)).rejects.toThrow(/La parada ya no existe/);
    await expect(commands.cancelStop(enturner, 6, 62)).rejects.toThrow(/La parada ya no existe/);
  });
  it("cannot cancel the last stop of a request on the road", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).cancelStop(admin, 5, 51)).rejects.toBeInstanceOf(TurnError);
    expect(calls.transitions).toHaveLength(0);
  });
  it("fails on a request that does not exist and tells when it changed meanwhile", async () => {
    const { ports, failTransitions } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).cancelStop(admin, 99, 1)).rejects.toBeInstanceOf(TurnError);
    failTransitions();
    await expect(createTurnCommands(ports, () => OPEN).cancelStop(enturner, 1, 12)).rejects.toThrow(/cambió/);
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
    await createTurnCommands(ports, () => AFTER).assign(admin, 1, { vehicleId: 9 });
    expect(calls.transitions).toEqual([
      { id: 1, expected: "pendiente", patch: expect.objectContaining({ status: "asignado", vehicleId: 9, estimatedDurationMinutes: 120 }) },
    ]);
  });
  it("persists the duration Leidy picked", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9, durationMinutes: 45 });
    expect(calls.transitions[0].patch.estimatedDurationMinutes).toBe(45);
  });
  it("starts from the history median of the address when no duration is given", async () => {
    const departedAt = new Date("2026-11-20T13:00:00Z");
    const trips: TripRecord[] = [{ destination: "finca", status: "cumplido", departedAt, arrivedAt: new Date(departedAt.getTime() + 75 * 60_000) }];
    const { ports, calls } = fakePorts({ turns: queue, trips });
    await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 });
    expect(calls.transitions[0].patch.estimatedDurationMinutes).toBe(75);
  });
  it("assigns a vehicle that already has trips that day, checking it again with the write", async () => {
    // Vehicle 5 (20 t) already has two trips on this jornada: this is its third (any number is allowed).
    const { ports, calls } = fakePorts({ turns: queue.slice(0, 3) });
    await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 5 });
    expect(calls.transitions).toHaveLength(1);
    expect(calls.guards).toEqual([{ vehicleId: 5, turnDayId: 1, exceptTurnId: 1, requestTons: 4.2 }]);
  });
  describe("trips per jornada and capacity per trip", () => {
    /** Vehicle 9 (30 t) with three trips assigned. */
    const threeTrips = (extra: TurnRecord[] = []) => [turn({ id: 1, weightTons: 5 }), ...[20, 21, 22].map((id) => assigned(id, 9, "asignado", { weightTons: 25 })), ...extra];

    it("assigns a fourth trip: the number of trips never blocks", async () => {
      const { ports, calls } = fakePorts({ turns: threeTrips() });
      await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 });
      expect(calls.transitions).toHaveLength(1);
    });
    it("assigns even when the day already carries more tons than the vehicle", async () => {
      const { ports, calls } = fakePorts({ turns: [...threeTrips(), assigned(23, 9, "asignado", { weightTons: 25 })] });
      await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 });
      expect(calls.transitions).toHaveLength(1);
    });
    it("assigns the third trip even when the other trips are heavy: the capacity is per trip", async () => {
      const { ports, calls } = fakePorts({ turns: [turn({ id: 1, weightTons: 30 }), ...threeTrips().slice(1, 3)] });
      await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 });
      expect(calls.transitions).toHaveLength(1);
    });
    it("does not count cancelled, not fulfilled or other days requests", async () => {
      const others = [
        assigned(40, 9, "cancelado"),
        assigned(41, 9, "no_cumplido"),
        assigned(42, 9, "asignado", { turnDayId: 2 }),
        assigned(43, 9, "asignado", { turnDayId: 2 }),
        assigned(44, 9, "asignado", { turnDayId: 2 }),
      ];
      const { ports, calls } = fakePorts({ turns: [turn({ id: 1, weightTons: 30 }), ...others] });
      // The fake lists by jornada, like the real port: requests 42 to 44 live in another one.
      await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 });
      expect(calls.transitions).toHaveLength(1);
    });
    it("leaves out the request itself when its vehicle is confirmed again", async () => {
      const { ports, calls } = fakePorts({ turns: [assigned(1, 9, "asignado", { weightTons: 30 }), ...threeTrips().slice(2)] });
      await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 });
      expect(calls.transitions).toHaveLength(1);
    });
    it("assigns on a vehicle with requests on the road and fulfilled ones", async () => {
      const turns = [turn({ id: 1, weightTons: 5 }), assigned(2, 9, "en_camino"), assigned(3, 9, "cumplido"), assigned(4, 9, "asignado")];
      const { ports, calls } = fakePorts({ turns });
      await createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 });
      expect(calls.transitions).toHaveLength(1);
    });
    it("blocks a vehicle without a registered capacity", async () => {
      const { ports, calls } = fakePorts({ turns: queue });
      await expect(createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 8 })).rejects.toThrow(
        "El carro TRN-008 no tiene capacidad registrada; regístrala en Vehículos.",
      );
      expect(calls.transitions).toHaveLength(0);
    });
    it("blocks a vehicle smaller than the request", async () => {
      const { ports } = fakePorts({ turns: queue });
      await expect(createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 7 })).rejects.toThrow("El carro TRN-007 tiene capacidad de 3 t; faltan 1,2 t.");
    });
    it("takes a request back to pendiente without checking any capacity", async () => {
      const { ports, calls } = fakePorts({ turns: [assigned(2, 7, "asignado", { weightTons: 10 })] });
      await createTurnCommands(ports, () => OPEN).assign(admin, 2, { vehicleId: null });
      expect(calls.transitions[0].patch).toMatchObject({ status: "pendiente", vehicleId: null });
      expect(calls.guards).toEqual([]);
    });
  });
  it("changes the vehicle of an asignado request", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).assign(admin, 2, { vehicleId: 9 });
    expect(calls.transitions[0]).toMatchObject({ id: 2, expected: "asignado", patch: { status: "asignado", vehicleId: 9 } });
  });
  it("unassigns back to pendiente, forgetting the estimate", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).assign(admin, 2, { vehicleId: null });
    expect(calls.transitions[0].patch).toMatchObject({ status: "pendiente", vehicleId: null, estimatedDurationMinutes: null });
  });
  it("refuses to change the vehicle of a request already on the road", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await expect(createTurnCommands(ports, () => OPEN).assign(admin, 4, { vehicleId: 9 })).rejects.toBeInstanceOf(TurnError);
    expect(calls.transitions).toHaveLength(0);
  });
  it("refuses a vehicle that is not active or does not exist", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.assign(admin, 1, { vehicleId: 6 })).rejects.toThrow(/activos/);
    await expect(commands.assign(admin, 1, { vehicleId: 97 })).rejects.toBeInstanceOf(TurnError);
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
    await expect(createTurnCommands(ports, () => OPEN).assign(admin, 1, { vehicleId: 9 })).rejects.toThrow(/cambió/);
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
  it("undoes the departure of an en_camino request: back to asignado, departedAt cleared, vehicle kept", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).undoDepart(admin, 3);
    expect(calls.transitions[0]).toMatchObject({ id: 3, expected: "en_camino", patch: { status: "asignado", departedAt: null, vehicleId: 5 } });
  });
  it("undoes the arrival of a cumplido request: back to en_camino, arrivedAt cleared, vehicle kept", async () => {
    const { ports, calls } = fakePorts({ turns: queue });
    await createTurnCommands(ports, () => OPEN).undoArrive(admin, 4);
    expect(calls.transitions[0]).toMatchObject({ id: 4, expected: "cumplido", patch: { status: "en_camino", arrivedAt: null, departedAt: new Date("2026-11-27T13:20:00Z"), vehicleId: 5 } });
  });
  it("refuses an undo the status does not allow, and from a non-admin", async () => {
    const { ports } = fakePorts({ turns: queue });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.undoDepart(admin, 2)).rejects.toBeInstanceOf(TurnError);
    await expect(commands.undoArrive(admin, 3)).rejects.toBeInstanceOf(TurnError);
    await expect(commands.undoDepart(enturner, 3)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.undoArrive(enturner, 4)).rejects.toBeInstanceOf(ForbiddenError);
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

describe("fileOf (who may see the remission file of a stop)", () => {
  const files = { 11: { filePath: FILE, createdBy: "e1" }, 12: { filePath: null, createdBy: "e1" } };

  it("gives the path to an admin and to the uploader", async () => {
    const { ports } = fakePorts({ files });
    const commands = createTurnCommands(ports, () => OPEN);
    expect(await commands.fileOf(admin, 11)).toBe(FILE);
    expect(await commands.fileOf(enturner, 11)).toBe(FILE);
  });
  it("refuses another enturner and a user without a flag", async () => {
    const { ports } = fakePorts({ files });
    const commands = createTurnCommands(ports, () => OPEN);
    await expect(commands.fileOf({ ...enturner, userId: "e2" }, 11)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.fileOf(nobody, 11)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("is null when the stop has no file or does not exist", async () => {
    const { ports } = fakePorts({ files });
    const commands = createTurnCommands(ports, () => OPEN);
    expect(await commands.fileOf(admin, 12)).toBeNull();
    expect(await commands.fileOf(admin, 99)).toBeNull();
  });
});
