/**
 * Commands of the mule allotment. Every write runs in one transaction with the vehicle locked, and records
 * itself in the change log there. Cell operations name the version the user saw, so nobody acts on something
 * another person just changed.
 */
import { ForbiddenError } from "@/lib/permissions";
import { todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import {
  datesBetween,
  DAY_NOTE_MAX,
  isMuleClass,
  isRestDay,
  MULE_COMMENT_MAX,
  needsActiveVehicle,
  planAssignment,
  type MuleClash,
  type MuleGroup,
  type MuleStatus,
} from "../domain/mule-allotment";
import { TurnError } from "../domain/turn-error";
import { assertVehicleAssignable } from "../domain/turn-rules";
import type { AssignMuleInput, MuleSeen, MuleUndo } from "./mule-allotment-schemas";

export interface MuleActor {
  userId: string;
  canAdmin: boolean;
}

export interface MuleRecord {
  id: number;
  date: IsoDate;
  /** Null when the vehicle was deleted; `plate` stays. */
  vehicleId: number | null;
  plate: string;
  group: MuleGroup;
  status: MuleStatus;
  /** Of this mula on this day; empty when there is none. */
  comment: string;
  version: number;
}

export interface MuleVehicle {
  id: number;
  plate: string;
  status: string;
  className: string;
}

export type MuleLogAction = "assign" | "move" | "confirm" | "unconfirm" | "comment" | "remove";

export interface MuleLogEntry {
  date: IsoDate;
  vehicleId: number | null;
  plate: string;
  action: MuleLogAction;
  fromGroup: MuleGroup | null;
  toGroup: MuleGroup | null;
  fromStatus: MuleStatus | null;
  toStatus: MuleStatus | null;
  changedBy: string;
  changedAt: Date;
}

export type NewMule = Omit<MuleRecord, "id" | "version"> & { createdBy: string };

export type MuleChanges = Partial<Pick<MuleRecord, "group" | "status" | "comment">> & { updatedBy: string };

/** What a transaction offers. */
export interface MuleTx {
  /** Reads the vehicle and keeps it locked until the transaction ends. */
  lockVehicle(id: number): Promise<MuleVehicle | null>;
  find(id: number): Promise<MuleRecord | null>;
  /** The days of one vehicle from `from` to `to`, both included. */
  ofVehicle(vehicleId: number, from: IsoDate, to: IsoDate): Promise<MuleRecord[]>;
  pendingOn(date: IsoDate): Promise<MuleRecord[]>;
  /** Answers the new row's id. */
  insert(row: NewMule): Promise<number>;
  /** False when the row no longer has this version. */
  update(id: number, version: number, changes: MuleChanges): Promise<boolean>;
  remove(id: number, version: number): Promise<boolean>;
  log(entries: MuleLogEntry[]): Promise<void>;
}

export interface MulePorts {
  transaction<T>(work: (tx: MuleTx) => Promise<T>): Promise<T>;
  holidays(): Promise<IsoDate[]>;
  saveNote(date: IsoDate, note: string, userId: string): Promise<void>;
  deleteNote(date: IsoDate): Promise<void>;
}

/** `skipped`: the Sundays and holidays left out of the range. */
export type AssignResult = { ok: true; changed: number; skipped: number } | { ok: false; clashes: MuleClash[] };

export type PlaceResult = { ok: true; undo: MuleUndo | null } | { ok: false; clashes: MuleClash[] };

export const REST_DAY = "Los domingos y festivos están bloqueados. Elige otro día.";

export const MULE_CHANGED = "La asignación cambió mientras la revisabas. Recarga la página.";

export function createMuleCommands(ports: MulePorts, clock: () => Date = () => new Date()) {
  function assertAdmin(actor: MuleActor): void {
    if (!actor.canAdmin) throw new ForbiddenError();
  }

  function entry(actor: MuleActor, row: Pick<MuleRecord, "date" | "vehicleId" | "plate">, action: MuleLogAction, before: Partial<MuleRecord>, after: Partial<MuleRecord>): MuleLogEntry {
    return {
      date: row.date,
      vehicleId: row.vehicleId,
      plate: row.plate,
      action,
      fromGroup: before.group ?? null,
      toGroup: after.group ?? null,
      fromStatus: before.status ?? null,
      toStatus: after.status ?? null,
      changedBy: actor.userId,
      changedAt: clock(),
    };
  }

  /** The row as the user saw it, with its vehicle (locked first, so every writer takes locks in the same order). */
  async function seenRow(tx: MuleTx, { id, version }: MuleSeen): Promise<{ row: MuleRecord; vehicle: MuleVehicle | null }> {
    const found = await tx.find(id);
    const vehicle = found && found.vehicleId !== null ? await tx.lockVehicle(found.vehicleId) : null;
    const row = found ? await tx.find(id) : null;
    if (!row || row.version !== version) throw new TurnError(MULE_CHANGED);
    return { row, vehicle };
  }

  /** Moving or confirming a day from today on needs an existing, active vehicle. */
  function assertUsable(date: IsoDate, vehicle: MuleVehicle | null): void {
    if (!needsActiveVehicle([date], todayInBogota(clock()))) return;
    if (!vehicle) throw new TurnError("El vehículo ya no existe. Quita la mula de ese día.");
    assertVehicleAssignable(vehicle.status);
  }

  async function write(tx: MuleTx, actor: MuleActor, row: MuleRecord, action: MuleLogAction, changes: Partial<Pick<MuleRecord, "group" | "status" | "comment">>): Promise<void> {
    if (!(await tx.update(row.id, row.version, { ...changes, updatedBy: actor.userId }))) throw new TurnError(MULE_CHANGED);
    await tx.log([entry(actor, row, action, row, { ...row, ...changes })]);
  }

  async function insert(tx: MuleTx, actor: MuleActor, row: Omit<MuleRecord, "id" | "version">): Promise<number> {
    const id = await tx.insert({ ...row, createdBy: actor.userId });
    await tx.log([entry(actor, row, "assign", {}, row)]);
    return id;
  }

  /**
   * Keeps the days that are not a Sunday or a holiday, refusing when none is left. Read before opening a
   * transaction, which would otherwise wait for a second connection. Without the holidays nothing is written:
   * a locked day would go unnoticed.
   */
  async function workdayFilter(): Promise<(dates: IsoDate[]) => IsoDate[]> {
    let holidays: Set<IsoDate>;
    try {
      holidays = new Set(await ports.holidays());
    } catch (e) {
      console.error("the holidays could not be read", e);
      throw new TurnError("No se pudieron leer los festivos. Inténtalo de nuevo.");
    }
    return (dates) => {
      const working = dates.filter((date) => !isRestDay(date, holidays));
      if (working.length === 0) throw new TurnError(REST_DAY);
      return working;
    };
  }

  async function allot(tx: MuleTx, actor: MuleActor, { vehicleId, group, dates, decisions }: Pick<AssignMuleInput, "vehicleId" | "group" | "decisions"> & { dates: IsoDate[] }) {
    const vehicle = await tx.lockVehicle(vehicleId);
    if (!vehicle) throw new TurnError("El vehículo ya no existe. Elige otro.");
    if (!isMuleClass(vehicle.className)) throw new TurnError(`El vehículo ${vehicle.plate} no es un tractocamión.`);
    if (needsActiveVehicle(dates, todayInBogota(clock()))) assertVehicleAssignable(vehicle.status);
    const existing = await tx.ofVehicle(vehicleId, dates[0], dates[dates.length - 1]);
    const plan = planAssignment(dates, group, existing, decisions);
    if (!plan.ok) return plan;
    const added: number[] = [];
    for (const date of plan.inserts) added.push(await insert(tx, actor, { date, vehicleId, plate: vehicle.plate, group, status: "pendiente", comment: "" }));
    for (const row of existing.filter((r) => plan.moves.includes(r.date))) {
      await write(tx, actor, row, "move", { group, status: "pendiente" });
    }
    return { ok: true as const, added, changed: plan.inserts.length + plan.moves.length };
  }

  async function removeRow(tx: MuleTx, actor: MuleActor, row: MuleRecord): Promise<void> {
    if (!(await tx.remove(row.id, row.version))) throw new TurnError(MULE_CHANGED);
    await tx.log([entry(actor, row, "remove", row, {})]);
  }

  return {
    /** Allots a mula to a group for a range of days; writes nothing while a clash is undecided. */
    async assign(actor: MuleActor, input: AssignMuleInput): Promise<AssignResult> {
      assertAdmin(actor);
      const all = datesBetween(input.from, input.to);
      const dates = (await workdayFilter())(all);
      return ports.transaction(async (tx): Promise<AssignResult> => {
        const result = await allot(tx, actor, { ...input, dates });
        return result.ok ? { ok: true, changed: result.changed, skipped: all.length - dates.length } : result;
      });
    },

    /** One dropped day: like `assign`, answering what undoes it. A clash writes nothing. */
    async place(actor: MuleActor, { vehicleId, date, group }: { vehicleId: number; date: IsoDate; group: MuleGroup }): Promise<PlaceResult> {
      assertAdmin(actor);
      const dates = (await workdayFilter())([date]);
      return ports.transaction(async (tx): Promise<PlaceResult> => {
        const result = await allot(tx, actor, { vehicleId, group, dates, decisions: [] });
        if (!result.ok) return result;
        const [id] = result.added;
        return { ok: true, undo: id === undefined ? null : { kind: "added", id, version: 1 } };
      });
    },

    /** Puts a drop back exactly as it was, only while nothing else has changed that day. */
    async undo(actor: MuleActor, undo: MuleUndo): Promise<void> {
      assertAdmin(actor);
      await ports.transaction(async (tx) => {
        if (undo.kind === "removed") {
          const { date, group, status, comment } = undo;
          const vehicle = undo.vehicleId === null ? null : await tx.lockVehicle(undo.vehicleId);
          assertUsable(date, vehicle);
          if (vehicle && (await tx.ofVehicle(vehicle.id, date, date)).length > 0) throw new TurnError(MULE_CHANGED);
          await insert(tx, actor, { date, vehicleId: vehicle?.id ?? null, plate: vehicle?.plate ?? undo.plate, group, status, comment });
          return;
        }
        const { row, vehicle } = await seenRow(tx, undo);
        if (undo.kind === "added") return removeRow(tx, actor, row);
        assertUsable(row.date, vehicle);
        await write(tx, actor, row, "move", { group: undo.group, status: undo.status });
      });
    },

    /** Changes the group of one day; the new group has to confirm it again. */
    async move(actor: MuleActor, seen: MuleSeen, group: MuleGroup): Promise<MuleUndo | null> {
      assertAdmin(actor);
      const workdays = await workdayFilter();
      return ports.transaction(async (tx): Promise<MuleUndo | null> => {
        const { row, vehicle } = await seenRow(tx, seen);
        workdays([row.date]);
        if (row.group === group) return null;
        assertUsable(row.date, vehicle);
        await write(tx, actor, row, "move", { group, status: "pendiente" });
        return { kind: "changed", id: row.id, version: row.version + 1, group: row.group, status: row.status };
      });
    },

    async setStatus(actor: MuleActor, seen: MuleSeen, status: MuleStatus): Promise<void> {
      assertAdmin(actor);
      const workdays = await workdayFilter();
      await ports.transaction(async (tx) => {
        const { row, vehicle } = await seenRow(tx, seen);
        workdays([row.date]);
        if (row.status === status) return;
        if (status === "confirmada") assertUsable(row.date, vehicle);
        await write(tx, actor, row, status === "confirmada" ? "confirm" : "unconfirm", { status });
      });
    },

    /** The comment of one mula on one day; an empty one clears it. Allowed on a stopped mula: it may say why. */
    async setComment(actor: MuleActor, seen: MuleSeen, text: string): Promise<void> {
      assertAdmin(actor);
      const comment = text.trim();
      if (comment.length > MULE_COMMENT_MAX) throw new TurnError(`El comentario no puede pasar de ${MULE_COMMENT_MAX} caracteres.`);
      const workdays = await workdayFilter();
      await ports.transaction(async (tx) => {
        const { row } = await seenRow(tx, seen);
        workdays([row.date]);
        if (row.comment !== comment) await write(tx, actor, row, "comment", { comment });
      });
    },

    /** Confirms every pending mula of the day, skipping (and counting) the ones that are not active. */
    async confirmDay(actor: MuleActor, date: IsoDate): Promise<{ confirmed: number; skipped: number }> {
      assertAdmin(actor);
      (await workdayFilter())([date]);
      return ports.transaction(async (tx) => {
        const needsActive = needsActiveVehicle([date], todayInBogota(clock()));
        const ids = (await tx.pendingOn(date)).flatMap((r) => r.vehicleId ?? []).sort((a, b) => a - b);
        const vehicles = new Map<number, MuleVehicle | null>();
        for (const id of ids) vehicles.set(id, await tx.lockVehicle(id));
        let confirmed = 0;
        let skipped = 0;
        // Read again once the vehicles are locked: a row may have changed in between.
        for (const row of await tx.pendingOn(date)) {
          // A mula assigned meanwhile was not locked: it stays pending for the next look.
          if (row.vehicleId !== null && !vehicles.has(row.vehicleId)) continue;
          const vehicle = row.vehicleId === null ? null : vehicles.get(row.vehicleId);
          if (needsActive && vehicle?.status !== "ACTIVE") {
            skipped += 1;
            continue;
          }
          await write(tx, actor, row, "confirm", { status: "confirmada" });
          confirmed += 1;
        }
        return { confirmed, skipped };
      });
    },

    /** Takes a mula out of one day; always allowed, also to clean up a Sunday or holiday. */
    async remove(actor: MuleActor, seen: MuleSeen): Promise<MuleUndo> {
      assertAdmin(actor);
      return ports.transaction(async (tx): Promise<MuleUndo> => {
        const { row } = await seenRow(tx, seen);
        await removeRow(tx, actor, row);
        const { date, vehicleId, plate, group, status, comment } = row;
        return { kind: "removed", date, vehicleId, plate, group, status, comment };
      });
    },

    /** The day's note; an empty one deletes it. */
    async saveNote(actor: MuleActor, date: IsoDate, text: string): Promise<void> {
      assertAdmin(actor);
      const note = text.trim();
      if (note.length > DAY_NOTE_MAX) throw new TurnError(`La nota no puede pasar de ${DAY_NOTE_MAX} caracteres.`);
      (await workdayFilter())([date]);
      if (note === "") await ports.deleteNote(date);
      else await ports.saveNote(date, note, actor.userId);
    },
  };
}
