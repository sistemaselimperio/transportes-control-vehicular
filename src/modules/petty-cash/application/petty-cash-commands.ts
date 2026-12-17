/**
 * Command use cases of the petty-cash ledgers. Every one is scoped to the owning user: a ledger or
 * expense of another user is reported as missing, never touched.
 */
import { randomUUID } from "node:crypto";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { sniffFileKind } from "@/modules/shared/domain/file-kind";
import type { VehicleFileStorage } from "@/modules/documents/application/vehicle-file-ports";
import type { VehicleStatus } from "@/modules/alerts/domain/alert-status";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { assertEditable } from "@/modules/vehicles/domain/vehicle-rules";
import type { ResponsibilityType } from "../domain/expense";
import { isPossibleDuplicate } from "../domain/invoice";
import { wouldBeFirst } from "../domain/ledger-balances";
import { logbookLinkBlocker, type ServiceKind } from "../domain/logbook-link";
import type { ExpenseInput, LedgerInput } from "./petty-cash-schemas";
import { resolveOwner, resolveVehicle } from "./expense-resolvers";

/** A rule refused the operation; the message is for the user. */
export class PettyCashError extends Error {}

/** The unique (user, number) index refused a ledger: another one took that number first. */
export class LedgerNumberTakenError extends Error {
  constructor() {
    super("El número de planilla ya está en uso.");
  }
}

/** Tries to take the next number before giving up; each loss means a concurrent create won it. */
const MAX_NUMBER_ATTEMPTS = 5;

/** Object storage for the attachments; paths are `<userId>/<uuid>`. */
export type PettyCashStorage = VehicleFileStorage;

export interface AttachmentUpload {
  fileName: string;
  mimeType: string;
  data: Buffer;
}

export interface StoredAttachment {
  path: string;
  name: string;
  mimeType: string;
}

export interface ExpenseValues {
  detail: string;
  invoiceNumber: string | null;
  efk: string | null;
  /** The issuing supplier's NIT, digits only. */
  nit: string | null;
  supplierName: string | null;
  /** The party the invoice is billed to; `ownerId` links it when it is a known owner. */
  company: string | null;
  ownerId: number | null;
  responsibilityType: ResponsibilityType | null;
  vehicleId: number | null;
  vehicleLabel: string | null;
  value: number | null;
  needsReview: boolean;
  possibleDuplicate: boolean;
}

export interface SupplierEntry {
  nit: string;
  supplierName: string | null;
  responsibilityType: ResponsibilityType | null;
}

/** The maintenance entry ("bitácora") an expense stands for. The expense is the source of truth. */
export interface LogbookEntryValues {
  vehicleId: number;
  date: IsoDate;
  kind: ServiceKind;
  description: string;
  provider: string | null;
  price: number;
  km: number | null;
}

/** `adoptServiceId`: an existing unlinked entry to take over instead of creating a new one. */
export interface LogbookWrite {
  entry: LogbookEntryValues;
  adoptServiceId: number | null;
}

/** An unlinked logbook entry that looks like the expense (same vehicle, date and price). */
export interface LogbookDuplicate {
  id: number;
  date: IsoDate;
  kind: ServiceKind;
  description: string;
  provider: string | null;
  price: number | null;
  km: number | null;
}

/** `duplicate` is set when nothing was saved because the user must first decide about an existing entry. */
export interface ExpenseSaveResult {
  duplicate: LogbookDuplicate | null;
}

export interface PettyCashPorts {
  /** Date, id and permanent number of every ledger of the user. */
  listLedgerKeys(userId: string): Promise<Array<{ id: number; date: IsoDate; number: number }>>;
  setInitialBalance(userId: string, amount: number): Promise<void>;
  /** Throws `LedgerNumberTakenError` when the user already has a ledger with this number. */
  insertLedger(userId: string, values: { date: IsoDate; compenseAmount: number; number: number }): Promise<{ id: number }>;
  /** False when the user has no such ledger. */
  updateLedger(userId: string, id: number, values: { date: IsoDate; compenseAmount: number }): Promise<boolean>;
  findLedger(userId: string, id: number): Promise<{ id: number; date: IsoDate } | null>;
  /** Deletes the ledger with its expenses; returns their attachment paths, or null when the user has no such ledger. */
  deleteLedger(userId: string, id: number): Promise<string[] | null>;
  findVehicleByPlate(plate: string): Promise<{ id: number; plate: string } | null>;
  /** Every owner an invoice can be billed to. */
  listOwners(): Promise<Array<{ id: number; name: string }>>;
  /** Every fleet vehicle, for the AI to match plates against. */
  listFleet(): Promise<Array<{ id: number; plate: string }>>;
  listSuppliers(): Promise<SupplierEntry[]>;
  /** Invoice numbers of the user's expenses with this supplier NIT, leaving out `excludeExpenseId`. */
  listInvoiceNumbers(userId: string, nit: string, excludeExpenseId?: number): Promise<Array<string | null>>;
  /** `logbook`: the entry to create in the same transaction (null or absent: none). */
  insertExpense(ledgerId: number, values: ExpenseValues & { attachment: StoredAttachment | null; logbook?: LogbookWrite | null }): Promise<void>;
  /** An expense of one of the user's ledgers. */
  findExpense(userId: string, id: number): Promise<{
    id: number;
    ledgerId: number;
    attachmentPath: string | null;
    needsReview: boolean;
    /** The expense already has its entry in the logbook. */
    logbookLinked: boolean;
  } | null>;
  /**
   * `attachment`: undefined keeps the current one, null removes it. `logbook`: undefined leaves the
   * linked entry alone, null deletes it, a value creates or updates it, all in the same transaction.
   * False when the expense is gone.
   */
  updateExpense(id: number, values: ExpenseValues & { attachment?: StoredAttachment | null; logbook?: LogbookWrite | null }): Promise<boolean>;
  /** The linked logbook entry goes with it (cascade). */
  deleteExpense(id: number): Promise<boolean>;
  findVehicleStatus(id: number): Promise<VehicleStatus | null>;
  /** The oldest logbook entry of the vehicle with this date and price that no expense is linked to. */
  findUnlinkedService(match: { vehicleId: number; date: IsoDate; price: number }): Promise<LogbookDuplicate | null>;
  /** A blank name or responsibility must not erase the one already known for this NIT. */
  upsertSupplier(supplier: SupplierEntry): Promise<void>;
}

const NO_LEDGER = "La planilla no existe.";
const NO_EXPENSE = "El gasto no existe.";
const NO_LOGBOOK = "Este gasto no se puede enviar a la bitácora.";

const ONLY_ALLOWED_FILES = "Solo se permiten archivos PDF, JPG, PNG o WebP.";

function assertCanAttach(file: AttachmentUpload) {
  if (!(ALLOWED_MIME as readonly string[]).includes(file.mimeType)) {
    throw new PettyCashError(ONLY_ALLOWED_FILES);
  }
  if (file.data.length === 0) throw new PettyCashError("El archivo está vacío.");
  if (file.data.length > MAX_FILE_BYTES) throw new PettyCashError("El archivo supera el límite de 4 MB.");
}

export function createPettyCashCommands(ports: PettyCashPorts, storage: PettyCashStorage) {
  /** A typed company must be one of the existing ones; empty is allowed (the expense stays pending). */
  async function ownerOf(company: string | null) {
    if (!company?.trim()) return { ownerId: null, company: null };
    const owner = resolveOwner(company, await ports.listOwners());
    if (owner.ownerId === null) throw new PettyCashError("Elige una empresa de la lista.");
    return owner;
  }

  /** Manual entry is always complete and reviewed; a duplicate is flagged, never refused. */
  async function toValues(userId: string, input: ExpenseInput, excludeExpenseId?: number): Promise<ExpenseValues> {
    const sameNit = await ports.listInvoiceNumbers(userId, input.nit, excludeExpenseId);
    return {
      detail: input.detail,
      invoiceNumber: input.invoiceNumber,
      efk: input.efk,
      nit: input.nit,
      supplierName: input.supplierName,
      responsibilityType: input.responsibilityType,
      value: input.value,
      needsReview: false,
      possibleDuplicate: isPossibleDuplicate(input.nit, input.invoiceNumber, sameNit),
      ...(await ownerOf(input.company)),
      ...(await resolveVehicle(ports, input.vehicle)),
    };
  }

  async function store(userId: string, file: AttachmentUpload): Promise<StoredAttachment> {
    assertCanAttach(file);
    // The bytes decide the type it is stored and served with; the browser-declared one is not trusted.
    const mimeType = sniffFileKind(file.data)?.mimeType;
    if (!mimeType) throw new PettyCashError(ONLY_ALLOWED_FILES);
    const path = `${userId}/${randomUUID()}`;
    await storage.put(path, file.data, mimeType);
    return { path, name: file.fileName, mimeType };
  }

  const discard = (paths: string[]) =>
    paths.length === 0
      ? Promise.resolve()
      : storage.remove(paths).catch((err) => console.error("petty cash attachment removal failed", err));

  /**
   * What to do with the expense's logbook entry: nothing (`write: null`, which deletes an existing
   * link on update), a write, or a question for the user about an entry that may be the same one.
   * Everything is checked before any file is stored or row written.
   */
  async function planLogbook(
    input: ExpenseInput,
    values: ExpenseValues,
    ledgerDate: () => Promise<IsoDate>,
    current: { needsReview: boolean; linked: boolean },
  ): Promise<{ write: LogbookWrite | null; duplicate: LogbookDuplicate | null }> {
    if (!input.logbook) return { write: null, duplicate: null };
    const date = await ledgerDate();
    const { vehicleId, value } = values;
    const blocker = logbookLinkBlocker({ ledgerDate: date, fleetVehicle: vehicleId !== null, value, needsReview: current.needsReview });
    if (blocker || vehicleId === null || value === null) throw new PettyCashError(blocker ?? NO_LOGBOOK);
    const status = await ports.findVehicleStatus(vehicleId);
    if (!status) throw new PettyCashError("El vehículo no existe.");
    assertEditable(status);

    const entry: LogbookEntryValues = {
      vehicleId,
      date,
      kind: input.logbook.kind,
      description: values.detail,
      provider: values.supplierName,
      price: value,
      km: input.logbook.km,
    };
    if (current.linked) return { write: { entry, adoptServiceId: null }, duplicate: null };
    const answer = input.logbookDuplicate;
    if (answer?.action === "link") return { write: { entry, adoptServiceId: answer.serviceId }, duplicate: null };
    if (answer === null) {
      const duplicate = await ports.findUnlinkedService({ vehicleId, date, price: value });
      if (duplicate) return { write: null, duplicate };
    }
    return { write: { entry, adoptServiceId: null }, duplicate: null };
  }

  async function rememberSupplier(input: ExpenseInput) {
    if (input.supplierName || input.responsibilityType) {
      await ports.upsertSupplier({ nit: input.nit, supplierName: input.supplierName, responsibilityType: input.responsibilityType });
    }
  }

  /**
   * Numbers are permanent: the next one is the highest ever taken plus one (deleting never frees
   * one, a backdated ledger still gets the next). Two creates racing for the same number collide on
   * the unique index; the loser re-reads and tries again.
   */
  async function insertNumbered(userId: string, input: LedgerInput, existing: Array<{ number: number }>) {
    let keys = existing;
    for (let attempt = 1; ; attempt++) {
      const number = keys.reduce((max, k) => Math.max(max, k.number), 0) + 1;
      try {
        const { id } = await ports.insertLedger(userId, { date: input.date, compenseAmount: input.compenseAmount, number });
        return { id, number };
      } catch (e) {
        if (!(e instanceof LedgerNumberTakenError) || attempt >= MAX_NUMBER_ATTEMPTS) throw e;
        keys = await ports.listLedgerKeys(userId);
      }
    }
  }

  return {
    async createLedger(userId: string, input: LedgerInput) {
      const existing = await ports.listLedgerKeys(userId);
      // The opening balance is typed for the earliest ledger only: the very first one, or a new one
      // dated before all the others (it then becomes the start of the chain).
      if (wouldBeFirst(existing, { id: null, date: input.date })) {
        await ports.setInitialBalance(userId, input.openingBalance ?? 0);
      }
      return insertNumbered(userId, input, existing);
    },

    async updateLedger(userId: string, id: number, input: LedgerInput) {
      if (!(await ports.findLedger(userId, id))) throw new PettyCashError(NO_LEDGER);
      if (!(await ports.updateLedger(userId, id, { date: input.date, compenseAmount: input.compenseAmount }))) {
        throw new PettyCashError(NO_LEDGER);
      }
      if (input.openingBalance !== null) {
        // Re-read after the change: moving the date can change which ledger comes first.
        const keys = await ports.listLedgerKeys(userId);
        const others = keys.filter((k) => k.id !== id);
        if (wouldBeFirst(others, { id, date: input.date })) await ports.setInitialBalance(userId, input.openingBalance);
      }
    },

    async deleteLedger(userId: string, id: number) {
      const paths = await ports.deleteLedger(userId, id);
      if (paths === null) throw new PettyCashError(NO_LEDGER);
      // The rows are gone; a failed removal only leaves orphan objects, so it never fails the delete.
      await discard(paths);
    },

    /** Saved, or `duplicate` set when the user must first decide about an existing logbook entry. */
    async addExpense(userId: string, ledgerId: number, input: ExpenseInput, file: AttachmentUpload | null): Promise<ExpenseSaveResult> {
      const ledger = await ports.findLedger(userId, ledgerId);
      if (!ledger) throw new PettyCashError(NO_LEDGER);
      const values = await toValues(userId, input);
      const { write, duplicate } = await planLogbook(input, values, async () => ledger.date, { needsReview: false, linked: false });
      if (duplicate) return { duplicate };
      // Bytes first: a row must never point at an object that does not exist.
      const attachment = file ? await store(userId, file) : null;
      try {
        await ports.insertExpense(ledgerId, { ...values, attachment, logbook: write });
      } catch (e) {
        if (attachment) await discard([attachment.path]);
        throw e;
      }
      await rememberSupplier(input);
      return { duplicate: null };
    },

    /** Saving through the edit form (also the review form) is the review: it clears the flag. */
    async updateExpense(
      userId: string,
      id: number,
      input: ExpenseInput,
      change: { upload: AttachmentUpload | null; remove: boolean },
    ): Promise<ExpenseSaveResult> {
      const current = await ports.findExpense(userId, id);
      if (!current) throw new PettyCashError(NO_EXPENSE);
      const values = await toValues(userId, input, id);
      const ledgerDate = async () => {
        const ledger = await ports.findLedger(userId, current.ledgerId);
        if (!ledger) throw new PettyCashError(NO_LEDGER);
        return ledger.date;
      };
      const { write, duplicate } = await planLogbook(input, values, ledgerDate, {
        needsReview: current.needsReview,
        linked: current.logbookLinked,
      });
      if (duplicate) return { duplicate };
      const attachment = change.upload ? await store(userId, change.upload) : change.remove ? null : undefined;
      // The form always says whether the entry is wanted: no write deletes the linked one.
      const written = { ...values, logbook: write };
      let updated: boolean;
      try {
        updated = await ports.updateExpense(id, attachment === undefined ? written : { ...written, attachment });
      } catch (e) {
        if (attachment) await discard([attachment.path]);
        throw e;
      }
      if (!updated) {
        if (attachment) await discard([attachment.path]);
        throw new PettyCashError(NO_EXPENSE);
      }
      if (attachment !== undefined && current.attachmentPath) await discard([current.attachmentPath]);
      await rememberSupplier(input);
      return { duplicate: null };
    },

    async deleteExpense(userId: string, id: number) {
      const current = await ports.findExpense(userId, id);
      if (!current) throw new PettyCashError(NO_EXPENSE);
      if (!(await ports.deleteExpense(id))) throw new PettyCashError(NO_EXPENSE);
      if (current.attachmentPath) await discard([current.attachmentPath]);
    },
  };
}

export type PettyCashCommands = ReturnType<typeof createPettyCashCommands>;
