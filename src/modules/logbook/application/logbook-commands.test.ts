import { describe, expect, it } from "vitest";
import { RuleError } from "@/modules/vehicles/domain/vehicle-rules";
import { createLogbookCommands } from "./logbook-commands";
import type { EntryKind, LogbookRepository, VehicleRef } from "./logbook-ports";

const TODAY = "2026-10-17";

/** In-memory fake: plates map to vehicles, entry ids map to the vehicle they belong to. */
function fakeRepo(
  vehicles: Record<string, VehicleRef>,
  entries: Record<string, number> = {},
  bulkCount = 0,
  /** Entries that come from the petty cash, as `kind:id`, and how many of the vehicle's services do. */
  fromPettyCash: { entries: string[]; services: number } = { entries: [], services: 0 },
) {
  const calls: Array<{ op: string; args: unknown }> = [];
  const repo: LogbookRepository = {
    findVehicle: async (plate) => vehicles[plate] ?? null,
    findEntryVehicle: async (kind, id) => {
      const vehicleId = entries[`${kind}:${id}`];
      return Object.values(vehicles).find((v) => v.id === vehicleId) ?? null;
    },
    create: async (kind, vehicleId, values) => void calls.push({ op: "create", args: { kind, vehicleId, values } }),
    update: async (kind, id, values) => void calls.push({ op: "update", args: { kind, id, values } }),
    remove: async (kind, id) => void calls.push({ op: "remove", args: { kind, id } }),
    isFromPettyCash: async (kind, id) => fromPettyCash.entries.includes(`${kind}:${id}`),
    countFromPettyCash: async () => fromPettyCash.services,
    removeMany: async (kind, vehicleId, range) => {
      calls.push({ op: "removeMany", args: { kind, vehicleId, range } });
      return bulkCount;
    },
  };
  return { repo, calls };
}

const active: VehicleRef = { id: 1, status: "ACTIVE", isTrailer: false };
const sold: VehicleRef = { id: 2, status: "SOLD", isTrailer: false };
const trailer: VehicleRef = { id: 3, status: "ACTIVE", isTrailer: true };

const setup = (bulkCount = 0, linkedServices = 0) => {
  const { repo, calls } = fakeRepo(
    { "AAA-111": active, "BBB-222": sold, "R-001": trailer },
    { "service:7": 1, "service:20": 1, "tire:8": 2, "tire:9": 3 },
    bulkCount,
    { entries: ["service:20"], services: linkedServices },
  );
  return { commands: createLogbookCommands(repo, () => TODAY), calls };
};

const service = {
  date: "2026-10-01",
  kind: "CORRECTIVE" as const,
  description: "Cambio de bomba",
  provider: "Taller",
  km: null,
  price: 100000,
  notes: null,
};

describe("create", () => {
  it("stores the record on the vehicle with the plate", async () => {
    const { commands, calls } = setup();
    const result = await commands.create("service", "AAA-111", service);
    expect(result.message).toBe("Mantenimiento registrado.");
    expect(calls).toEqual([{ op: "create", args: { kind: "service", vehicleId: 1, values: service } }]);
  });

  it("has a message per kind", async () => {
    const { commands } = setup();
    expect((await commands.create("tire", "AAA-111", { date: TODAY, quantity: 2, reference: "x", provider: null, price: null, notes: null })).message).toBe(
      "Cambio de llantas registrado.",
    );
    expect((await commands.create("fuel", "AAA-111", { date: TODAY, gallons: 10, urea: null, amount: 1000, provider: null })).message).toBe(
      "Tanqueo registrado.",
    );
  });

  it("sends the tire changes of a trailer to its per-position tab", async () => {
    const { commands, calls } = setup();
    const tire = { date: TODAY, quantity: 2, reference: "x", provider: null, price: null, notes: null };
    await expect(commands.create("tire", "R-001", tire)).rejects.toThrow(/Llantas/);
    expect(calls).toEqual([]);
  });

  it("rejects fuel fills on a trailer", async () => {
    const { commands, calls } = setup();
    const fuel = { date: TODAY, gallons: 10, urea: null, amount: 1000, provider: null };
    await expect(commands.create("fuel", "R-001", fuel)).rejects.toThrow(/remolque.*combustible/);
    expect(calls).toEqual([]);
  });

  it("still records the other kinds on a trailer", async () => {
    const { commands } = setup();
    expect((await commands.create("service", "R-001", service)).message).toBe("Mantenimiento registrado.");
  });

  it("rejects an unknown vehicle", async () => {
    const { commands, calls } = setup();
    await expect(commands.create("service", "ZZZ-999", service)).rejects.toThrow(/no existe/);
    expect(calls).toEqual([]);
  });

  it("rejects sold vehicles", async () => {
    const { commands } = setup();
    await expect(commands.create("service", "BBB-222", service)).rejects.toThrow(RuleError);
  });

  it("rejects a future date", async () => {
    const { commands } = setup();
    await expect(commands.create("service", "AAA-111", { ...service, date: "2026-10-18" })).rejects.toThrow(RuleError);
  });
});

describe("update", () => {
  it("rewrites the record", async () => {
    const { commands, calls } = setup();
    const result = await commands.update("service", 7, service);
    expect(result.message).toBe("Registro actualizado.");
    expect(calls).toEqual([{ op: "update", args: { kind: "service", id: 7, values: service } }]);
  });

  it("keeps the old tire changes of a trailer editable", async () => {
    const { commands, calls } = setup();
    const tire = { date: TODAY, quantity: 2, reference: "x", provider: null, price: null, notes: null };
    await commands.update("tire", 9, tire);
    expect(calls).toEqual([{ op: "update", args: { kind: "tire", id: 9, values: tire } }]);
  });

  it("rejects a record that no longer exists", async () => {
    const { commands } = setup();
    await expect(commands.update("service", 99, service)).rejects.toThrow(/ya no existe/);
  });

  it("rejects records of sold vehicles", async () => {
    const { commands } = setup();
    await expect(
      commands.update("tire", 8, { date: TODAY, quantity: 2, reference: "x", provider: null, price: null, notes: null }),
    ).rejects.toThrow(RuleError);
  });

  it("rejects a future date", async () => {
    const { commands } = setup();
    await expect(commands.update("service", 7, { ...service, date: "2027-01-01" })).rejects.toThrow(RuleError);
  });
});

const FROM_PETTY_CASH = "Este registro viene de la caja menor; corrígelo desde la planilla.";

describe("records that come from the petty cash", () => {
  it("cannot be edited", async () => {
    const { commands, calls } = setup();
    await expect(commands.update("service", 20, service)).rejects.toThrow(FROM_PETTY_CASH);
    await expect(commands.update("service", 20, service)).rejects.toThrow(RuleError);
    expect(calls).toEqual([]);
  });

  it("cannot be deleted", async () => {
    const { commands, calls } = setup();
    await expect(commands.remove("service", 20)).rejects.toThrow(FROM_PETTY_CASH);
    expect(calls).toEqual([]);
  });

  it("make a bulk delete of the services refuse, naming how many", async () => {
    const { commands, calls } = setup(5, 2);
    await expect(commands.removeAll("service", "AAA-111", { from: null, to: null })).rejects.toThrow(
      "2 registros vienen de la caja menor: corrígelos desde la planilla. No se eliminó nada.",
    );
    expect(calls).toEqual([]);
  });

  it("say it in the singular for one record", async () => {
    const { commands } = setup(5, 1);
    await expect(commands.removeAll("service", "AAA-111", { from: null, to: null })).rejects.toThrow(
      "1 registro viene de la caja menor: corrígelo desde la planilla. No se eliminó nada.",
    );
  });

  it("do not stop the bulk delete of the other lists", async () => {
    const { commands } = setup(4, 3);
    expect((await commands.removeAll("tire", "AAA-111", { from: null, to: null })).message).toBe(
      "Se eliminaron 4 registros de llantas.",
    );
  });
});

describe("remove", () => {
  it("deletes the record", async () => {
    const { commands, calls } = setup();
    const kind: EntryKind = "service";
    expect((await commands.remove(kind, 7)).message).toBe("Registro eliminado.");
    expect(calls).toEqual([{ op: "remove", args: { kind, id: 7 } }]);
  });

  it("rejects a record that no longer exists", async () => {
    const { commands } = setup();
    await expect(commands.remove("service", 99)).rejects.toThrow(/ya no existe/);
  });

  it("rejects records of sold vehicles", async () => {
    const { commands } = setup();
    await expect(commands.remove("tire", 8)).rejects.toThrow(RuleError);
  });
});

describe("removeAll", () => {
  const range = { from: "2026-01-01", to: null } as const;

  it("deletes the vehicle's records of the kind inside the period and counts them", async () => {
    const { commands, calls } = setup(75);
    const result = await commands.removeAll("service", "AAA-111", range);
    expect(result.message).toBe("Se eliminaron 75 registros de mantenimiento.");
    expect(calls).toEqual([{ op: "removeMany", args: { kind: "service", vehicleId: 1, range } }]);
  });

  it("speaks in singular for one record and names the oil changes", async () => {
    const { commands } = setup(1);
    const result = await commands.removeAll("oil", "AAA-111", { from: null, to: null });
    expect(result.message).toBe("Se eliminó 1 registro de aceite.");
  });

  it("rejects an unknown vehicle", async () => {
    const { commands, calls } = setup(3);
    await expect(commands.removeAll("fuel", "ZZZ-999", range)).rejects.toThrow(/no existe/);
    expect(calls).toEqual([]);
  });

  it("rejects sold vehicles without deleting", async () => {
    const { commands, calls } = setup(3);
    await expect(commands.removeAll("tire", "BBB-222", range)).rejects.toThrow(RuleError);
    expect(calls).toEqual([]);
  });

  it("says so when nothing matched", async () => {
    const { commands } = setup(0);
    await expect(commands.removeAll("fuel", "AAA-111", range)).rejects.toThrow(/No hay registros/);
  });
});
