import { describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { TurnError } from "@/modules/turns/domain/turn-rules";
import { fakeTurnStore, mcpUser, turnRecord, turnStopRecord, type FakeTurnSeed } from "./fake-repository";
import { createTurnMcpWrites } from "./turn-mcp-writes";

/** Friday 2026-11-27 10:00 in Bogotá. */
const clock = () => new Date("2026-11-27T15:00:00Z");

const admin = mcpUser({ admin: true, write: true, userId: "admin" });
const owner = mcpUser({ enturn: true, write: true, userId: "e1" });
const other = mcpUser({ enturn: true, write: true, userId: "e2" });

function setup(seed: FakeTurnSeed = {}) {
  const store = fakeTurnStore(seed);
  const invalidate = vi.fn();
  const writes = createTurnMcpWrites({ ports: store.ports, repository: store.repository, invalidate, clock });
  return { ...store, invalidate, writes };
}

const assigned = (id: number, status: "asignado" | "en_camino" | "cumplido" = "asignado") => turnRecord(id, { status, vehicleId: 5 });

describe("permissions", () => {
  const adminOnly = (writes: ReturnType<typeof setup>["writes"], user: typeof owner) => [
    () => writes.assignVehicle(user, { solicitud_id: 10, placa: "TRN-005" }),
    () => writes.depart(user, { solicitud_id: 10 }),
    () => writes.arrive(user, { solicitud_id: 10 }),
    () => writes.undoDepart(user, { solicitud_id: 10 }),
    () => writes.undoArrive(user, { solicitud_id: 10 }),
    () => writes.notFulfilled(user, { solicitud_id: 10, motivo: "Varado" }),
    () => writes.changeDate(user, { solicitud_id: 10, fecha: "2026-12-04" }),
    () => writes.reception(user, { accion: "cerrar" }),
  ];

  it("refuses an enturnadora every admin write", async () => {
    const { writes, calls, invalidate } = setup({ turns: [assigned(10)] });
    for (const write of adminOnly(writes, owner)) await expect(write()).rejects.toBeInstanceOf(ForbiddenError);
    expect([calls.transitions, calls.edits, calls.savedDays]).toEqual([[], [], []]);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("refuses an admin whose token has no write scope", async () => {
    const { writes, calls } = setup({ turns: [assigned(10)] });
    const readOnly = mcpUser({ admin: true });
    for (const write of [...adminOnly(writes, readOnly), () => writes.cancel(readOnly, { solicitud_id: 10 }), () => writes.cancelStop(readOnly, { solicitud_id: 10, parada_id: 101 })]) {
      await expect(write()).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect([calls.transitions, calls.edits, calls.savedDays]).toEqual([[], [], []]);
  });

  it("does not let an enturnadora cancel someone else's request or stop", async () => {
    const two = turnRecord(10, { stops: [turnStopRecord(101), turnStopRecord(102, { position: 2 })] });
    const { writes, calls, invalidate } = setup({ turns: [two] });
    await expect(writes.cancel(other, { solicitud_id: 10 })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(writes.cancelStop(other, { solicitud_id: 10, parada_id: 101 })).rejects.toBeInstanceOf(ForbiddenError);
    expect([calls.transitions, calls.edits]).toEqual([[], []]);
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("assignVehicle", () => {
  it("resolves the plate, however it is typed, and saves the duration", async () => {
    const { writes, calls, invalidate } = setup({ turns: [turnRecord(10)] });
    const result = await writes.assignVehicle(admin, { solicitud_id: 10, placa: "trn 005", duracion_minutos: 90 });
    expect(calls.transitions).toMatchObject([{ id: 10, patch: { status: "asignado", vehicleId: 5, estimatedDurationMinutes: 90 } }]);
    expect(result).toMatchObject({ id: 10, fecha: "2026-11-27", estado: "asignado", vehiculo: "TRN-005" });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("takes the vehicle back with a null plate", async () => {
    const { writes } = setup({ turns: [assigned(10)] });
    expect(await writes.assignVehicle(admin, { solicitud_id: 10, placa: null })).toMatchObject({ estado: "pendiente", vehiculo: null });
  });

  it("refuses an unknown plate and a request heavier than the vehicle, without invalidating", async () => {
    const { writes, calls, invalidate } = setup({ turns: [turnRecord(10)] });
    await expect(writes.assignVehicle(admin, { solicitud_id: 10, placa: "ZZZ999" })).rejects.toThrow("ZZZ999");
    await expect(writes.assignVehicle(admin, { solicitud_id: 10, placa: "TRN-007" })).rejects.toBeInstanceOf(TurnError);
    expect(calls.transitions).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("trip steps", () => {
  it.each([
    ["depart", "asignado", "en_camino"],
    ["arrive", "en_camino", "cumplido"],
    ["undoDepart", "en_camino", "asignado"],
    ["undoArrive", "cumplido", "asignado"],
  ] as const)("%s takes a request from %s to %s", async (step, from, to) => {
    const { writes, invalidate } = setup({ turns: [assigned(10, from)] });
    expect(await writes[step](admin, { solicitud_id: 10 })).toMatchObject({ id: 10, estado: to });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("marks a request not fulfilled with its reason", async () => {
    const { writes, calls } = setup({ turns: [assigned(10)] });
    expect(await writes.notFulfilled(admin, { solicitud_id: 10, motivo: "  Varado  " })).toMatchObject({ estado: "no_cumplido" });
    expect(calls.transitions[0].patch.notFulfilledReason).toBe("Varado");
    await expect(writes.notFulfilled(admin, { solicitud_id: 10, motivo: "   " })).rejects.toThrow("Escribe el motivo");
  });

  it("passes the rule's message through and does not invalidate", async () => {
    const { writes, invalidate } = setup({ turns: [turnRecord(10)] });
    await expect(writes.depart(admin, { solicitud_id: 10 })).rejects.toThrow("Solo una solicitud asignada puede salir.");
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("cancel and cancelStop", () => {
  it("lets the owner cancel her pending request while the window is open", async () => {
    const { writes, invalidate } = setup({ turns: [turnRecord(10)] });
    expect(await writes.cancel(owner, { solicitud_id: 10 })).toEqual({ solicitud_id: 10, estado: "cancelado" });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("cancels one stop and keeps the others", async () => {
    const two = turnRecord(10, { stops: [turnStopRecord(101), turnStopRecord(102, { position: 2 })] });
    const { writes, invalidate } = setup({ turns: [two] });
    const result = await writes.cancelStop(owner, { solicitud_id: 10, parada_id: 101 });
    expect(result).toMatchObject({ id: 10, estado: "pendiente", paradas: [{ parada_id: 102 }] });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("cancels the whole request with its last stop", async () => {
    const { writes } = setup({ turns: [turnRecord(10)] });
    expect(await writes.cancelStop(admin, { solicitud_id: 10, parada_id: 101 })).toEqual({ solicitud_id: 10, estado: "cancelado" });
  });
});

describe("changeDate", () => {
  const stops = () => [
    turnStopRecord(101, { remissionNumber: "CEM-320", filePath: "turnos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf", weightTons: 4.215, mapsUrl: "https://maps.app.goo.gl/abc" }),
    turnStopRecord(102, { position: 2, destination: null, clientLocationId: 9, filePath: "turnos/2026/11/223e4567-e89b-42d3-a456-426614174000.pdf" }),
    turnStopRecord(103, { position: 3, status: "cancelada", destination: "Anulada" }),
  ];
  const request = () => turnRecord(10, { status: "asignado", vehicleId: 5, stops: stops(), weightTons: 8.415, notes: "Por la entrada norte", neededAt: new Date("2026-11-27T13:30:00Z") });

  it("moves the request keeping every stop, file, the hour, the note and the vehicle", async () => {
    const { writes, calls, turns, invalidate } = setup({ turns: [request()] });
    const result = await writes.changeDate(admin, { solicitud_id: 10, fecha: "2026-12-04" });
    const moved = turns.find((t) => t.id === 10)!;
    expect(calls.edits[0].edit.fields).toMatchObject({ notes: "Por la entrada norte", neededAt: new Date("2026-12-04T13:30:00Z") });
    expect(calls.edits[0].edit.cancellation).toBeNull();
    expect(moved.stops).toEqual(stops());
    expect(moved.vehicleId).toBe(5);
    expect(result).toMatchObject({ fecha: "2026-12-04", estado: "asignado", vehiculo: "TRN-005", hora_requerida: "2026-12-04 08:30" });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("writes nothing when the date does not change", async () => {
    const { writes, calls, invalidate } = setup({ turns: [request()] });
    expect(await writes.changeDate(admin, { solicitud_id: 10, fecha: "2026-11-27" })).toMatchObject({ fecha: "2026-11-27" });
    expect(calls.edits).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("refuses a request without stops instead of cancelling it", async () => {
    const { writes, calls } = setup({ turns: [turnRecord(10, { stops: [] })] });
    await expect(writes.changeDate(admin, { solicitud_id: 10, fecha: "2026-12-04" })).rejects.toBeInstanceOf(TurnError);
    expect(calls.edits).toEqual([]);
  });

  it("refuses an impossible date and a Sunday", async () => {
    const { writes, calls, invalidate } = setup({ turns: [request()] });
    await expect(writes.changeDate(admin, { solicitud_id: 10, fecha: "2026-02-31" })).rejects.toThrow("Fecha inválida");
    await expect(writes.changeDate(admin, { solicitud_id: 10, fecha: "2026-11-29" })).rejects.toBeInstanceOf(TurnError);
    expect(calls.edits).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("reception", () => {
  it("opens today's window and the next day's, and answers the hours", async () => {
    const { writes, calls, invalidate } = setup();
    const result = await writes.reception(admin, { accion: "abrir", hoy: { desde: "06:30", hasta: "17:30" }, dia_siguiente: { desde: "08:00", hasta: "16:00" } });
    expect(calls.savedDays[0].rows.map((r) => r.date)).toEqual(["2026-11-27", "2026-11-28"]);
    expect(result).toEqual({
      hoy: { fecha: "2026-11-27", activa: true, desde: "06:30", hasta: "17:30" },
      dia_siguiente: { fecha: "2026-11-28", desde: "08:00", hasta: "16:00" },
    });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("closes what is open", async () => {
    const { writes, calls } = setup();
    expect(await writes.reception(admin, { accion: "cerrar" })).toMatchObject({ hoy: { hasta: "10:00" } });
    expect(calls.savedDays).toHaveLength(1);
  });

  it("refuses to open without hours or with inverted ones, without invalidating", async () => {
    const { writes, calls, invalidate } = setup();
    await expect(writes.reception(admin, { accion: "abrir" })).rejects.toBeInstanceOf(TurnError);
    await expect(writes.reception(admin, { accion: "abrir", hoy: { desde: "18:00", hasta: "06:00" } })).rejects.toBeInstanceOf(TurnError);
    expect(calls.savedDays).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
