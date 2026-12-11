/**
 * Commands of the daily cash box. Rules live in the domain; this layer talks to the ports, checks
 * that a box belongs to the shared chain of the actor's owner, that the actor may edit it and that it
 * is open, and turns a refusal into a `DailyCashError`.
 */
import { canEditBox, canReopenBox, type DailyCashAccess } from "@/lib/permissions";
import { formatDisplayDate, type IsoDate } from "@/modules/shared/domain/dates";
import { assertBoxOpen, canCloseBox, DailyCashError, isFirstBox, previousBox, type BoxKey, type BoxStatus } from "../domain/box-rules";
import type { CashCount } from "../domain/cash-count";
import { classifyImport, type Classified, type Company, type ParsedVoucher } from "../domain/voucher-import";

export type EntryKind = "expense" | "income";
export type EntrySource = "import" | "manual";

export interface NewEntry {
  kind: EntryKind;
  company: Company | null;
  voucherNumber: string | null;
  detail: string;
  value: number;
  source: EntrySource;
}

/** Who runs a command: the signed-in user and her place in the shared chain. */
export interface DailyCashActor extends DailyCashAccess {
  userId: string;
}

export interface StoredBox {
  id: number;
  /** Who created the box; null for one created before the chain was shared (the owner's). */
  createdBy: string | null;
  date: IsoDate;
  status: BoxStatus;
  openingBalance: number | null;
}

export interface ExpenseValues {
  company: Company;
  detail: string;
  value: number;
}

export interface IncomeValues {
  detail: string;
  value: number;
}

export interface DailyCashPorts {
  /** Every box of the chain of this owner. */
  listBoxKeys(ownerId: string): Promise<BoxKey[]>;
  /** One box of the chain of this owner; null when it does not exist or is in another chain. */
  findBox(ownerId: string, id: number): Promise<StoredBox | null>;
  insertBox(ownerId: string, createdBy: string, values: { date: IsoDate; openingBalance: number | null }): Promise<{ id: number }>;
  setStatus(id: number, status: BoxStatus): Promise<void>;
  setOpeningBalance(id: number, value: number): Promise<void>;
  deleteBox(id: number): Promise<void>;
  /** One entry of a box of the chain of this owner, with the status and creator of that box. */
  findEntry(
    ownerId: string,
    id: number,
  ): Promise<{ id: number; boxId: number; kind: EntryKind; source: EntrySource; boxStatus: BoxStatus; boxCreatedBy: string | null } | null>;
  /** All the rows or none. */
  insertEntries(boxId: number, rows: NewEntry[]): Promise<void>;
  updateEntry(id: number, values: { company: Company | null; detail: string; value: number }): Promise<void>;
  deleteEntry(id: number): Promise<void>;
  /** The `voucherKey`s among these vouchers that are already stored, in any box. */
  findStoredVoucherKeys(rows: ReadonlyArray<Pick<ParsedVoucher, "company" | "voucherNumber">>): Promise<Set<string>>;
  /** Replaces the whole arqueo of a box. */
  replaceCounts(boxId: number, counts: CashCount): Promise<void>;
}

const BOX_GONE = "La caja no existe.";
const ENTRY_GONE = "El movimiento ya no existe.";
const NOT_YOURS = "Solo puedes modificar las cajas que tú creaste.";
const OWNER_ONLY = "Solo la responsable de la caja puede abrirla de nuevo.";

function assertCanEdit(actor: DailyCashActor, createdBy: string | null): void {
  if (!canEditBox(actor, actor.userId, createdBy)) throw new DailyCashError(NOT_YOURS);
}

export function createDailyCashCommands(ports: DailyCashPorts) {
  /** A box of the actor's chain (any member may see it, not necessarily edit it). */
  async function requireBox(actor: DailyCashActor, id: number): Promise<StoredBox> {
    const box = await ports.findBox(actor.ownerId, id);
    if (!box) throw new DailyCashError(BOX_GONE);
    return box;
  }

  /** A box of the chain the actor may edit. */
  async function requireEditableBox(actor: DailyCashActor, id: number): Promise<StoredBox> {
    const box = await requireBox(actor, id);
    assertCanEdit(actor, box.createdBy);
    return box;
  }

  async function requireOpenBox(actor: DailyCashActor, id: number): Promise<StoredBox> {
    const box = await requireEditableBox(actor, id);
    assertBoxOpen(box.status);
    return box;
  }

  async function requireEditableEntry(actor: DailyCashActor, id: number) {
    const entry = await ports.findEntry(actor.ownerId, id);
    if (!entry) throw new DailyCashError(ENTRY_GONE);
    assertCanEdit(actor, entry.boxCreatedBy);
    assertBoxOpen(entry.boxStatus);
    return entry;
  }

  /** Splits the vouchers into new ones and duplicates (stored in any box, or repeated). */
  async function previewImport<T extends ParsedVoucher>(rows: readonly T[]): Promise<Classified<T>> {
    return classifyImport(rows, await ports.findStoredVoucherKeys(rows));
  }

  return {
    previewImport,

    /** The opening balance is typed only when the new box would be the earliest of the chain. Owner and members create. */
    async createBox(actor: DailyCashActor, input: { date: IsoDate; openingBalance: number | null }): Promise<{ id: number }> {
      const keys = await ports.listBoxKeys(actor.ownerId);
      if (keys.some((b) => b.date === input.date)) throw new DailyCashError("Ya hay una caja para esa fecha.");
      const latestClosed = keys.filter((b) => b.status === "closed").reduce<IsoDate | null>((m, b) => (m === null || b.date > m ? b.date : m), null);
      if (latestClosed !== null && input.date < latestClosed) {
        throw new DailyCashError(`Hay una caja cerrada el ${formatDisplayDate(latestClosed)}: no se puede crear una caja con fecha anterior. Usa una fecha posterior o abre esa caja primero.`);
      }
      const first = isFirstBox(keys, input.date);
      if (first && input.openingBalance === null) {
        throw new DailyCashError("Escribe el saldo inicial: esta será la primera caja.");
      }
      return ports.insertBox(actor.ownerId, actor.userId, { date: input.date, openingBalance: first ? input.openingBalance : null });
    },

    async setOpeningBalance(actor: DailyCashActor, boxId: number, value: number): Promise<void> {
      const box = await requireOpenBox(actor, boxId);
      const keys = await ports.listBoxKeys(actor.ownerId);
      if (previousBox(keys, box.id) !== null) {
        throw new DailyCashError("El saldo inicial solo se escribe en la primera caja; las demás parten del arqueo anterior.");
      }
      await ports.setOpeningBalance(box.id, value);
    },

    async closeBox(actor: DailyCashActor, boxId: number): Promise<void> {
      const box = await requireEditableBox(actor, boxId);
      if (box.status === "closed") return;
      const keys = await ports.listBoxKeys(actor.ownerId);
      if (!canCloseBox(keys, box.id)) {
        const previous = previousBox(keys, box.id)!;
        throw new DailyCashError(`Cierra primero la caja del ${formatDisplayDate(previous.date)}.`);
      }
      await ports.setStatus(box.id, "closed");
    },

    async reopenBox(actor: DailyCashActor, boxId: number): Promise<void> {
      if (!canReopenBox(actor)) throw new DailyCashError(OWNER_ONLY);
      const box = await requireBox(actor, boxId);
      if (box.status === "open") return;
      await ports.setStatus(box.id, "open");
    },

    /** Only an open box: its imported vouchers become importable again. */
    async deleteBox(actor: DailyCashActor, boxId: number): Promise<void> {
      const box = await requireOpenBox(actor, boxId);
      const keys = await ports.listBoxKeys(actor.ownerId);
      if (keys.some((b) => b.date > box.date)) {
        throw new DailyCashError("Solo se puede eliminar la última caja: elimina primero las cajas posteriores.");
      }
      await ports.deleteBox(box.id);
    },

    async addExpense(actor: DailyCashActor, boxId: number, values: ExpenseValues): Promise<void> {
      const box = await requireOpenBox(actor, boxId);
      await ports.insertEntries(box.id, [{ kind: "expense", company: values.company, voucherNumber: null, detail: values.detail, value: values.value, source: "manual" }]);
    },

    async addIncome(actor: DailyCashActor, boxId: number, values: IncomeValues): Promise<void> {
      const box = await requireOpenBox(actor, boxId);
      await ports.insertEntries(box.id, [{ kind: "income", company: null, voucherNumber: null, detail: values.detail, value: values.value, source: "manual" }]);
    },

    /** Manual entries only: an imported voucher is deleted and imported again instead. */
    async updateEntry(actor: DailyCashActor, entryId: number, values: { company: Company | null; detail: string; value: number }): Promise<void> {
      const entry = await requireEditableEntry(actor, entryId);
      if (entry.source === "import") {
        throw new DailyCashError("Un comprobante importado no se edita: elimínalo y vuelve a importarlo.");
      }
      if (entry.kind === "expense" && values.company === null) throw new DailyCashError("Elige la empresa del egreso.");
      await ports.updateEntry(entry.id, { company: entry.kind === "expense" ? values.company : null, detail: values.detail, value: values.value });
    },

    async deleteEntry(actor: DailyCashActor, entryId: number): Promise<void> {
      const entry = await requireEditableEntry(actor, entryId);
      await ports.deleteEntry(entry.id);
    },

    /** Saves the new vouchers of the upload into the open box; the duplicates are left out. */
    async confirmImport(actor: DailyCashActor, boxId: number, rows: readonly ParsedVoucher[]): Promise<{ imported: number; duplicates: number }> {
      const box = await requireOpenBox(actor, boxId);
      const { toImport, duplicates } = await previewImport(rows);
      if (toImport.length === 0) throw new DailyCashError("No hay comprobantes nuevos para importar.");
      await ports.insertEntries(
        box.id,
        toImport.map((r) => ({ kind: "expense", company: r.company, voucherNumber: r.voucherNumber, detail: r.detail, value: r.value, source: "import" as const })),
      );
      return { imported: toImport.length, duplicates: duplicates.length };
    },

    async saveCounts(actor: DailyCashActor, boxId: number, counts: CashCount): Promise<void> {
      const box = await requireOpenBox(actor, boxId);
      await ports.replaceCounts(box.id, counts);
    },
  };
}

export type DailyCashCommands = ReturnType<typeof createDailyCashCommands>;
