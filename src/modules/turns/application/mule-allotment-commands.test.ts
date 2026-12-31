import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { TurnError } from "../domain/turn-error";
import { createMuleCommands, type MuleLogEntry, type MulePorts, type MuleRecord, type MuleVehicle } from "./mule-allotment-commands";
import type { AssignMuleInput } from "./mule-allotment-schemas";

const NOW = new Date("2026-12-30T15:00:00Z");
const leidy = { userId: "leidy", canAdmin: true };
const other = { userId: "esperanza", canAdmin: false };

const fleet: MuleVehicle[] = [
  { id: 1, plate: "JSL-986", status: "ACTIVE", className: "Tractocamión" },
  { id: 2, plate: "SKG-868", status: "IN_WORKSHOP", className: "Tractocamión" },
  { id: 3, plate: "ABC-123", status: "ACTIVE", className: "Camión" },
  { id: 4, plate: "TRN-084", status: "ACTIVE", className: "Tractocamión" },
];

const record = (over: Partial<MuleRecord> = {}): MuleRecord => ({ id: 1, date: "2026-12-30", vehicleId: 1, plate: "JSL-986", group: "maria", status: "pendiente", comment: "", version: 1, ...over });

/** In-memory ports: one transaction at a time, rolled back when the command throws. */
function fake(initial: MuleRecord[] = [], holidays: () => Promise<string[]> = async () => []) {
  let rows = initial.map((r) => ({ ...r }));
  let log: MuleLogEntry[] = [];
  const notes = new Map<string, string>();
  const locked: number[] = [];
  let nextId = 100;
  const match = (id: number, version: number) => rows.findIndex((r) => r.id === id && r.version === version);
  const ports: MulePorts = {
    async transaction(work) {
      const before = { rows: rows.map((r) => ({ ...r })), log: [...log] };
      try {
        return await work({
          async lockVehicle(id) {
            locked.push(id);
            return fleet.find((v) => v.id === id) ?? null;
          },
          find: async (id) => rows.find((r) => r.id === id) ?? null,
          ofVehicle: async (vehicleId, from, to) => rows.filter((r) => r.vehicleId === vehicleId && r.date >= from && r.date <= to),
          pendingOn: async (date) => rows.filter((r) => r.date === date && r.status === "pendiente"),
          async insert({ createdBy, ...row }) {
            expect(createdBy).toBe("leidy");
            const id = nextId++;
            rows.push({ ...row, id, version: 1 });
            return id;
          },
          async update(id, version, changes) {
            const i = match(id, version);
            if (i < 0) return false;
            const { group = rows[i].group, status = rows[i].status, comment = rows[i].comment } = changes;
            rows[i] = { ...rows[i], group, status, comment, version: version + 1 };
            return true;
          },
          async remove(id, version) {
            const i = match(id, version);
            if (i < 0) return false;
            rows.splice(i, 1);
            return true;
          },
          async log(entries) {
            log.push(...entries);
          },
        });
      } catch (e) {
        rows = before.rows;
        log = before.log;
        throw e;
      }
    },
    holidays,
    async saveNote(date, note) {
      notes.set(date, note);
    },
    async deleteNote(date) {
      notes.delete(date);
    },
  };
  return { commands: createMuleCommands(ports, () => NOW), rows: () => rows, log: () => log, notes, locked };
}

const assign = (over: Partial<AssignMuleInput> = {}): AssignMuleInput => ({ vehicleId: 1, group: "yohana", from: "2026-12-30", to: "2027-01-01", decisions: [], ...over });
const seen = { id: 1, version: 1 };

describe("permissions", () => {
  it("lets only the turns admin change anything", async () => {
    const t = fake([record()]);
    for (const run of [
      () => t.commands.assign(other, assign()),
      () => t.commands.move(other, seen, "yohana"),
      () => t.commands.setStatus(other, seen, "confirmada"),
      () => t.commands.setComment(other, seen, "x"),
      () => t.commands.confirmDay(other, "2026-12-30"),
      () => t.commands.remove(other, seen),
      () => t.commands.saveNote(other, "2026-12-30", "x"),
      () => t.commands.place(other, { vehicleId: 4, date: "2026-12-30", group: "maria" }),
      () => t.commands.undo(other, { kind: "added", ...seen }),
    ]) {
      await expect(run()).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(t.rows()).toEqual([record()]);
  });
});

describe("assign", () => {
  it("adds each free day as pending and logs it", async () => {
    const t = fake();
    expect(await t.commands.assign(leidy, assign())).toEqual({ ok: true, changed: 3, skipped: 0 });
    expect(t.rows().map((r) => [r.date, r.group, r.status, r.plate])).toEqual([
      ["2026-12-30", "yohana", "pendiente", "JSL-986"],
      ["2026-12-31", "yohana", "pendiente", "JSL-986"],
      ["2027-01-01", "yohana", "pendiente", "JSL-986"],
    ]);
    expect(t.log()[0]).toMatchObject({ action: "assign", fromGroup: null, toGroup: "yohana", fromStatus: null, toStatus: "pendiente", changedBy: "leidy", changedAt: NOW });
    expect(t.log()).toHaveLength(3);
    expect(t.locked).toEqual([1]);
  });

  it("writes nothing while there is an undecided clash", async () => {
    const t = fake([record({ status: "confirmada" })]);
    expect(await t.commands.assign(leidy, assign())).toEqual({ ok: false, clashes: [{ date: "2026-12-30", group: "maria" }] });
    expect(t.rows()).toHaveLength(1);
    expect(t.log()).toEqual([]);
  });

  it("moves a decided clash back to pending", async () => {
    const t = fake([record({ status: "confirmada" })]);
    await t.commands.assign(leidy, assign({ to: "2026-12-30", decisions: [{ date: "2026-12-30", from: "maria", action: "move" }] }));
    expect(t.rows()).toEqual([record({ group: "yohana", status: "pendiente", version: 2 })]);
    expect(t.log()).toMatchObject([{ action: "move", fromGroup: "maria", toGroup: "yohana", fromStatus: "confirmada", toStatus: "pendiente" }]);
  });

  it("only takes tractor units", async () => {
    await expect(fake().commands.assign(leidy, assign({ vehicleId: 3 }))).rejects.toThrow("tractocamión");
    await expect(fake().commands.assign(leidy, assign({ vehicleId: 99 }))).rejects.toBeInstanceOf(TurnError);
  });

  it("corrects history with any status but needs an active vehicle from today on", async () => {
    const past = fake();
    expect(await past.commands.assign(leidy, assign({ vehicleId: 2, from: "2026-12-28", to: "2026-12-29" }))).toEqual({ ok: true, changed: 2, skipped: 0 });
    const spanning = fake();
    await expect(spanning.commands.assign(leidy, assign({ vehicleId: 2, from: "2026-12-29", to: "2026-12-30" }))).rejects.toBeInstanceOf(TurnError);
    expect(spanning.rows()).toEqual([]);
  });
});

describe("Sundays and holidays", () => {
  // 2027-01-01 is a holiday (Friday) and 2027-01-03 a Sunday.
  const holidays = async () => ["2027-01-01"];
  const range = (over: Partial<AssignMuleInput> = {}) => assign({ to: "2027-01-04", ...over });

  it("leaves them out of a range, without asking about or touching what they had", async () => {
    const t = fake([record({ date: "2027-01-03" })], holidays);
    expect(await t.commands.assign(leidy, range())).toEqual({ ok: true, changed: 4, skipped: 2 });
    expect(t.rows()[0]).toEqual(record({ date: "2027-01-03" }));
    expect(t.rows().slice(1).map((r) => r.date)).toEqual(["2026-12-30", "2026-12-31", "2027-01-02", "2027-01-04"]);
  });

  it("refuses every change on one of them", async () => {
    for (const date of ["2027-01-01", "2027-01-03"]) {
      const row = record({ date });
      const t = fake([row], holidays);
      for (const change of [
        () => t.commands.assign(leidy, range({ from: date, to: date, vehicleId: 4 })),
        () => t.commands.place(leidy, { vehicleId: 4, date, group: "maria" }),
        () => t.commands.move(leidy, seen, "yohana"),
        () => t.commands.setStatus(leidy, seen, "confirmada"),
        () => t.commands.confirmDay(leidy, date),
        () => t.commands.saveNote(leidy, date, "x"),
      ]) {
        await expect(change()).rejects.toThrow("bloqueados");
      }
      expect(t.rows()).toEqual([row]);
      expect(t.notes.size).toBe(0);
    }
  });

  it("still lets a mula left there be removed", async () => {
    const t = fake([record({ date: "2027-01-03" })], holidays);
    await t.commands.remove(leidy, seen);
    expect(t.rows()).toEqual([]);
  });

  it("writes nothing when the holidays cannot be read", async () => {
    const t = fake([], () => Promise.reject(new Error("down")));
    await expect(t.commands.assign(leidy, range())).rejects.toBeInstanceOf(TurnError);
    expect(t.rows()).toEqual([]);
  });
});

describe("cell operations", () => {
  it("moves to another group, resetting to pending", async () => {
    const t = fake([record({ status: "confirmada" })]);
    await t.commands.move(leidy, seen, "esperanza");
    expect(t.rows()).toEqual([record({ group: "esperanza", status: "pendiente", version: 2 })]);
    expect(t.log()).toMatchObject([{ action: "move", toGroup: "esperanza" }]);
  });

  it("confirms and sets back to pending", async () => {
    const t = fake([record()]);
    await t.commands.setStatus(leidy, seen, "confirmada");
    await t.commands.setStatus(leidy, { id: 1, version: 2 }, "pendiente");
    expect(t.rows()).toEqual([record({ version: 3 })]);
    expect(t.log().map((e) => e.action)).toEqual(["confirm", "unconfirm"]);
  });

  it("removes a day, whatever the vehicle status", async () => {
    const t = fake([record({ vehicleId: 2, plate: "SKG-868" })]);
    await t.commands.remove(leidy, seen);
    expect(t.rows()).toEqual([]);
    expect(t.log()).toMatchObject([{ action: "remove", fromGroup: "maria", toGroup: null }]);
  });

  it("refuses a stale version or a row that is gone", async () => {
    const t = fake([record({ version: 2 })]);
    await expect(t.commands.move(leidy, seen, "yohana")).rejects.toThrow("cambió");
    await expect(t.commands.setStatus(leidy, seen, "confirmada")).rejects.toThrow("cambió");
    await expect(t.commands.remove(leidy, seen)).rejects.toThrow("cambió");
    await expect(t.commands.remove(leidy, { id: 9, version: 1 })).rejects.toBeInstanceOf(TurnError);
    expect(t.log()).toEqual([]);
  });

  it("needs an active vehicle to move or confirm from today on, not in the past", async () => {
    const t = fake([record({ vehicleId: 2, plate: "SKG-868" })]);
    await expect(t.commands.move(leidy, seen, "yohana")).rejects.toBeInstanceOf(TurnError);
    await expect(t.commands.setStatus(leidy, seen, "confirmada")).rejects.toBeInstanceOf(TurnError);
    const past = fake([record({ vehicleId: 2, plate: "SKG-868", date: "2026-12-29" })]);
    await past.commands.setStatus(leidy, seen, "confirmada");
    expect(past.rows()[0].status).toBe("confirmada");
  });

  it("handles a deleted vehicle: history only", async () => {
    await expect(fake([record({ vehicleId: null })]).commands.setStatus(leidy, seen, "confirmada")).rejects.toBeInstanceOf(TurnError);
    const past = fake([record({ vehicleId: null, date: "2026-12-29" })]);
    await past.commands.setStatus(leidy, seen, "confirmada");
    expect(past.rows()[0].status).toBe("confirmada");
  });
});

describe("drop and undo", () => {
  const place = { vehicleId: 4, date: "2026-12-30", group: "yohana" as const };

  it("undoes an assignment of a free day", async () => {
    const t = fake();
    const result = await t.commands.place(leidy, place);
    expect(result).toEqual({ ok: true, undo: { kind: "added", id: 100, version: 1 } });
    await t.commands.undo(leidy, result.ok ? result.undo! : undefined!);
    expect(t.rows()).toEqual([]);
    expect(t.log().map((e) => e.action)).toEqual(["assign", "remove"]);
  });

  it("undoes a copy, leaving the source day alone", async () => {
    const t = fake([record({ status: "confirmada" })]);
    const result = await t.commands.place(leidy, { vehicleId: 1, date: "2026-12-31", group: "maria" });
    await t.commands.undo(leidy, result.ok ? result.undo! : undefined!);
    expect(t.rows()).toEqual([record({ status: "confirmada" })]);
  });

  it("writes nothing on a clash and has nothing to undo in the same group", async () => {
    const t = fake([record()]);
    expect(await t.commands.place(leidy, { vehicleId: 1, date: "2026-12-30", group: "yohana" })).toEqual({ ok: false, clashes: [{ date: "2026-12-30", group: "maria" }] });
    expect(await t.commands.place(leidy, { vehicleId: 1, date: "2026-12-30", group: "maria" })).toEqual({ ok: true, undo: null });
    expect(t.log()).toEqual([]);
  });

  it("restores the previous group and status of a move", async () => {
    const t = fake([record({ status: "confirmada" })]);
    const undo = await t.commands.move(leidy, seen, "yohana");
    expect(undo).toEqual({ kind: "changed", id: 1, version: 2, group: "maria", status: "confirmada" });
    await t.commands.undo(leidy, undo!);
    expect(t.rows()).toEqual([record({ status: "confirmada", version: 3 })]);
    expect(t.log().at(-1)).toMatchObject({ action: "move", fromGroup: "yohana", toGroup: "maria", fromStatus: "pendiente", toStatus: "confirmada" });
  });

  it("restores a removed confirmed day", async () => {
    const t = fake([record({ status: "confirmada" })]);
    const undo = await t.commands.remove(leidy, seen);
    await t.commands.undo(leidy, undo);
    expect(t.rows()).toEqual([record({ id: 100, status: "confirmada" })]);
    expect(t.log().at(-1)).toMatchObject({ action: "assign", toGroup: "maria", toStatus: "confirmada" });
  });

  it("refuses once the row changed since the drop", async () => {
    const t = fake();
    const result = await t.commands.place(leidy, place);
    await t.commands.setStatus(leidy, { id: 100, version: 1 }, "confirmada");
    await expect(t.commands.undo(leidy, result.ok ? result.undo! : undefined!)).rejects.toThrow("cambió");

    const moved = fake([record()]);
    const undo = await moved.commands.move(leidy, seen, "yohana");
    await moved.commands.move(leidy, { id: 1, version: 2 }, "esperanza");
    await expect(moved.commands.undo(leidy, undo!)).rejects.toThrow("cambió");

    const removed = fake([record()]);
    const back = await removed.commands.remove(leidy, seen);
    await removed.commands.assign(leidy, assign({ to: "2026-12-30" }));
    await expect(removed.commands.undo(leidy, back)).rejects.toThrow("cambió");
    expect(removed.rows()).toHaveLength(1);
  });

  it("applies the vehicle rules to an undo", async () => {
    const stopped = fake();
    await expect(stopped.commands.undo(leidy, { kind: "removed", date: "2026-12-30", vehicleId: 2, plate: "SKG-868", group: "maria", status: "pendiente", comment: "" })).rejects.toBeInstanceOf(TurnError);
    expect(stopped.rows()).toEqual([]);
    await stopped.commands.undo(leidy, { kind: "removed", date: "2026-12-29", vehicleId: 2, plate: "SKG-868", group: "maria", status: "confirmada", comment: "" });
    expect(stopped.rows()).toMatchObject([{ plate: "SKG-868", status: "confirmada" }]);
  });
});

describe("confirmDay", () => {
  it("confirms every pending one and skips the stopped vehicles", async () => {
    const t = fake([record({ id: 1, vehicleId: 4, plate: "TRN-084" }), record({ id: 2, vehicleId: 2, plate: "SKG-868" }), record({ id: 3 }), record({ id: 4, date: "2026-12-31" })]);
    expect(await t.commands.confirmDay(leidy, "2026-12-30")).toEqual({ confirmed: 2, skipped: 1 });
    expect(t.rows().map((r) => r.status)).toEqual(["confirmada", "pendiente", "confirmada", "pendiente"]);
    expect(t.log().map((e) => e.action)).toEqual(["confirm", "confirm"]);
    // Vehicles are locked in one order, so two writers cannot deadlock.
    expect(t.locked).toEqual([1, 2, 4]);
  });

  it("confirms stopped vehicles of a past day", async () => {
    const t = fake([record({ vehicleId: 2, date: "2026-12-29" })]);
    expect(await t.commands.confirmDay(leidy, "2026-12-29")).toEqual({ confirmed: 1, skipped: 0 });
  });
});

describe("notes", () => {
  it("saves a trimmed note and deletes it when empty", async () => {
    const t = fake();
    await t.commands.saveNote(leidy, "2026-12-30", "  Restricción 10am - 11pm ");
    expect(t.notes.get("2026-12-30")).toBe("Restricción 10am - 11pm");
    await t.commands.saveNote(leidy, "2026-12-30", "   ");
    expect(t.notes.has("2026-12-30")).toBe(false);
  });

  it("refuses more than 120 characters", async () => {
    await expect(fake().commands.saveNote(leidy, "2026-12-30", "a".repeat(121))).rejects.toBeInstanceOf(TurnError);
  });
});

describe("comment", () => {
  it("saves it trimmed, keeping group and status, and logs it", async () => {
    const t = fake([record({ status: "confirmada" })]);
    await t.commands.setComment(leidy, seen, "  Sale 5am ");
    expect(t.rows()).toEqual([record({ status: "confirmada", comment: "Sale 5am", version: 2 })]);
    expect(t.log()).toMatchObject([{ action: "comment", fromGroup: "maria", toGroup: "maria", toStatus: "confirmada", changedBy: "leidy" }]);
  });

  it("clears it with an empty text and writes nothing when it is the same", async () => {
    const t = fake([record({ comment: "Sale 5am" })]);
    await t.commands.setComment(leidy, seen, "Sale 5am");
    expect(t.log()).toEqual([]);
    await t.commands.setComment(leidy, seen, " ");
    expect(t.rows()[0]).toMatchObject({ comment: "", version: 2 });
  });

  it("refuses a long text, an old version and a locked day, but not a stopped mula", async () => {
    const t = fake([record({ vehicleId: 2, plate: "SKG-868" }), record({ id: 2, date: "2027-01-01" })], async () => ["2027-01-01"]);
    await expect(t.commands.setComment(leidy, seen, "x".repeat(121))).rejects.toBeInstanceOf(TurnError);
    await expect(t.commands.setComment(leidy, { id: 1, version: 9 }, "x")).rejects.toBeInstanceOf(TurnError);
    await expect(t.commands.setComment(leidy, { id: 2, version: 1 }, "x")).rejects.toBeInstanceOf(TurnError);
    await t.commands.setComment(leidy, seen, "Sale del taller el viernes");
    expect(t.rows()[0].comment).toBe("Sale del taller el viernes");
  });

  it("stays when the group changes and comes back when a removal is undone", async () => {
    const t = fake([record({ comment: "Sale 5am" })]);
    await t.commands.move(leidy, seen, "yohana");
    expect(t.rows()[0]).toMatchObject({ group: "yohana", comment: "Sale 5am" });
    const undo = await t.commands.remove(leidy, { id: 1, version: 2 });
    await t.commands.undo(leidy, undo);
    expect(t.rows()[0]).toMatchObject({ group: "yohana", comment: "Sale 5am" });
  });
});
