import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  LedgerNumberTakenError,
  PettyCashError,
  type ExtraVehicle,
  type LogbookEntryValues,
  type LogbookWrite,
  type PettyCashPorts,
  type StoredAttachment,
} from "../application/petty-cash-commands";
import { SHARED_NOTE_PREFIX, type ServiceKind } from "../domain/logbook-link";
import { computeLedgerChain, firstLedgerId } from "../domain/ledger-balances";
import type { ExpenseRow, LedgerFigures, LedgerSheet, OwnerOption, SupplierRow, VehicleOption } from "../domain/petty-cash-rows";

const {
  pettyCashAccounts: accounts,
  pettyCashLedgers: ledgers,
  pettyCashExpenses: expenses,
  pettyCashSuppliers: suppliers,
  pettyCashExpenseVehicles: extraVehicles,
  vehicleServices: services,
} = schema;

/** The ledgers of a user with their expense totals, plus the typed opening balance of the first one. */
export async function loadLedgerFigures(userId: string): Promise<LedgerFigures> {
  const [account] = await db.select().from(accounts).where(eq(accounts.userId, userId)).limit(1);
  const rows = await db
    .select({
      id: ledgers.id,
      number: ledgers.number,
      date: ledgers.date,
      compenseAmount: ledgers.compenseAmount,
      expensesTotal: sql<number>`coalesce(sum(${expenses.value}), 0)::int`,
    })
    .from(ledgers)
    .leftJoin(expenses, eq(expenses.ledgerId, ledgers.id))
    .where(eq(ledgers.userId, userId))
    .groupBy(ledgers.id);
  return { initialBalance: account?.initialBalance ?? 0, ledgers: rows };
}

/** How many expenses of each ledger of the user still need review, by ledger id (ledgers with none are absent). */
export async function loadReviewCounts(userId: string): Promise<Record<number, number>> {
  const rows = await db
    .select({ ledgerId: expenses.ledgerId, count: sql<number>`count(*)::int` })
    .from(expenses)
    .innerJoin(ledgers, eq(ledgers.id, expenses.ledgerId))
    .where(and(eq(ledgers.userId, userId), eq(expenses.needsReview, true)))
    .groupBy(expenses.ledgerId);
  return Object.fromEntries(rows.map((r) => [r.ledgerId, r.count]));
}

/** The plates each expense is shared with besides its primary one, in the order they were chosen, by expense id. */
export async function loadExtraVehicleLabels(expenseIds: readonly number[]): Promise<Map<number, string[]>> {
  const byExpense = new Map<number, string[]>();
  if (expenseIds.length === 0) return byExpense;
  const rows = await db
    .select({ expenseId: extraVehicles.expenseId, label: extraVehicles.vehicleLabel })
    .from(extraVehicles)
    .where(inArray(extraVehicles.expenseId, [...expenseIds]))
    .orderBy(asc(extraVehicles.expenseId), asc(extraVehicles.position));
  for (const row of rows) byExpense.set(row.expenseId, [...(byExpense.get(row.expenseId) ?? []), row.label]);
  return byExpense;
}

function toExpenseRow(
  r: typeof expenses.$inferSelect,
  extras: readonly string[],
  link: { kind: ServiceKind; km: number | null } | null,
): ExpenseRow {
  return {
    id: r.id,
    detail: r.detail,
    invoiceNumber: r.invoiceNumber,
    efk: r.efk,
    efkSource: r.efk ? r.efkSource : null,
    nit: r.nit,
    supplierName: r.supplierName,
    company: r.company,
    responsibilityType: r.responsibilityType,
    vehicleId: r.vehicleId,
    vehicleLabel: r.vehicleLabel,
    extraVehicles: [...extras],
    value: r.value,
    attachment: r.attachmentPath ? { name: r.attachmentName ?? "Adjunto", mimeType: r.attachmentMime ?? "" } : null,
    needsReview: r.needsReview,
    possibleDuplicate: r.possibleDuplicate,
    logbook: link,
  };
}

/** How a ledger of the user is looked up: by its permanent number (URLs) or by its database id (old URLs). */
export type LedgerSelector = { number: number } | { id: number };

/** One ledger of the user (null when it is not theirs) with balances from the whole chain. */
export async function loadLedgerSheet(userId: string, selector: LedgerSelector): Promise<LedgerSheet | null> {
  const figures = await loadLedgerFigures(userId);
  const balance = computeLedgerChain(figures.initialBalance, figures.ledgers).find((l) =>
    "number" in selector ? l.number === selector.number : l.id === selector.id,
  );
  if (!balance) return null;
  const ledgerId = balance.id;
  const rows = await db.select().from(expenses).where(eq(expenses.ledgerId, ledgerId)).orderBy(asc(expenses.id));
  const ids = rows.map((r) => r.id);
  // An expense shared by several vehicles has one entry each, all with the same kind and km: the first speaks for it.
  const entries =
    ids.length === 0
      ? []
      : await db
          .select({ expenseId: services.pettyCashExpenseId, kind: services.kind, km: services.km })
          .from(services)
          .where(inArray(services.pettyCashExpenseId, ids))
          .orderBy(asc(services.id));
  const linkOf = new Map<number, { kind: ServiceKind; km: number | null }>();
  for (const e of entries) if (e.expenseId !== null && !linkOf.has(e.expenseId)) linkOf.set(e.expenseId, { kind: e.kind, km: e.km });
  const extras = await loadExtraVehicleLabels(ids);
  return {
    balance,
    expenses: rows.map((r) => toExpenseRow(r, extras.get(r.id) ?? [], linkOf.get(r.id) ?? null)),
    isFirst: firstLedgerId(figures.ledgers) === ledgerId,
    ledgerKeys: figures.ledgers.map((l) => ({ id: l.id, date: l.date })),
  };
}

export async function loadSuppliers(): Promise<SupplierRow[]> {
  const rows = await db.select().from(suppliers).orderBy(asc(suppliers.nit));
  return rows.map((r) => ({ nit: r.nit, supplierName: r.supplierName, responsibilityType: r.responsibilityType }));
}

/** The owners an invoice can be billed to, by name. */
export async function loadOwnerOptions(): Promise<OwnerOption[]> {
  return db.select({ id: schema.owners.id, name: schema.owners.name }).from(schema.owners).orderBy(asc(schema.owners.name));
}

/** Every vehicle of the fleet, sold ones included: an old expense may have been for one. */
export async function loadVehicleOptions(): Promise<VehicleOption[]> {
  return db
    .select({
      plate: schema.vehicles.plate,
      className: schema.vehicleClasses.name,
      sold: sql<boolean>`${schema.vehicles.status} = 'SOLD'`,
    })
    .from(schema.vehicles)
    .innerJoin(schema.vehicleClasses, eq(schema.vehicleClasses.id, schema.vehicles.classId))
    .orderBy(asc(schema.vehicles.plate));
}

/** The number of the user's ledger with this database id; null when it is not theirs. */
export async function findLedgerNumber(userId: string, id: number): Promise<number | null> {
  const [row] = await db
    .select({ number: ledgers.number })
    .from(ledgers)
    .where(and(eq(ledgers.id, id), eq(ledgers.userId, userId)))
    .limit(1);
  return row?.number ?? null;
}

/** The attachment of an expense, only when its ledger belongs to the user. */
export async function findExpenseAttachment(userId: string, expenseId: number): Promise<StoredAttachment | null> {
  const [row] = await db
    .select({ path: expenses.attachmentPath, name: expenses.attachmentName, mimeType: expenses.attachmentMime })
    .from(expenses)
    .innerJoin(ledgers, eq(ledgers.id, expenses.ledgerId))
    .where(and(eq(expenses.id, expenseId), eq(ledgers.userId, userId)))
    .limit(1);
  if (!row?.path) return null;
  return { path: row.path, name: row.name ?? "adjunto", mimeType: row.mimeType ?? "application/octet-stream" };
}

const attachmentColumns = (a: StoredAttachment | null) => ({
  attachmentPath: a?.path ?? null,
  attachmentName: a?.name ?? null,
  attachmentMime: a?.mimeType ?? null,
});

/**
 * The source of the EFK after the form saved `efk`: none without EFK, the same one when the text did not
 * change (an EFK linked from SysCafé stays so), and "manual" when a person typed or changed it.
 */
function efkSourceAfterEdit(efk: string | null) {
  if (!efk) return sql`null`;
  return sql`case when ${expenses.efk} is not distinct from ${efk} then ${expenses.efkSource} else 'manual' end`;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * An entry keeps whatever note a person wrote in the logbook, except the "Compartido con" one this sync
 * wrote itself (the expense stopped being shared): that one goes.
 */
function updateEntry(tx: Tx, id: number, entry: LogbookEntryValues) {
  const notes =
    entry.notes ?? sql`case when ${services.notes} like ${`${SHARED_NOTE_PREFIX}%`} then null else ${services.notes} end`;
  return tx.update(services).set({ ...entry, notes }).where(eq(services.id, id));
}

/**
 * Brings the logbook entries of an expense in line with it, inside the caller's transaction: one entry
 * per vehicle of the expense. The entry of a vehicle that already has one is updated; a new vehicle takes
 * over the unlinked entry the user chose (when it is that vehicle's), reuses the row of a vehicle that
 * left the expense, or gets a new entry; the entries of the vehicles that left and were not reused are
 * deleted. `null` deletes every entry.
 */
async function syncLogbook(tx: Tx, expenseId: number, logbook: LogbookWrite | null) {
  if (logbook === null) {
    await tx.delete(services).where(eq(services.pettyCashExpenseId, expenseId));
    return;
  }
  const current = await tx
    .select({ id: services.id, vehicleId: services.vehicleId })
    .from(services)
    .where(eq(services.pettyCashExpenseId, expenseId));
  const wanted = new Set(logbook.entries.map((e) => e.vehicleId));
  const spare = current.filter((c) => !wanted.has(c.vehicleId)).map((c) => c.id);
  let adoptPending = logbook.adoptServiceId !== null;

  for (const entry of logbook.entries) {
    const row = current.find((c) => c.vehicleId === entry.vehicleId);
    if (row) {
      await updateEntry(tx, row.id, entry);
      continue;
    }
    if (adoptPending && logbook.adoptServiceId !== null) {
      const taken = await tx
        .update(services)
        // The entry keeps the note a person wrote on it unless the expense is shared.
        .set({ ...entry, notes: entry.notes ?? sql`${services.notes}`, pettyCashExpenseId: expenseId })
        .where(and(eq(services.id, logbook.adoptServiceId), eq(services.vehicleId, entry.vehicleId), isNull(services.pettyCashExpenseId)))
        .returning({ id: services.id });
      if (taken.length > 0) {
        adoptPending = false;
        continue;
      }
    }
    const reusable = spare.shift();
    if (reusable !== undefined) await updateEntry(tx, reusable, entry);
    else await tx.insert(services).values({ ...entry, pettyCashExpenseId: expenseId });
  }
  if (adoptPending) throw new PettyCashError("El registro de la bitácora ya no está disponible. Intenta de nuevo.");
  if (spare.length > 0) await tx.delete(services).where(inArray(services.id, spare));
}

/** Replaces the extra vehicles of an expense with these, in order, inside the caller's transaction. */
async function syncExtraVehicles(tx: Tx, expenseId: number, vehicles: readonly ExtraVehicle[]) {
  await tx.delete(extraVehicles).where(eq(extraVehicles.expenseId, expenseId));
  if (vehicles.length === 0) return;
  await tx.insert(extraVehicles).values(vehicles.map((v, position) => ({ expenseId, vehicleId: v.vehicleId, vehicleLabel: v.plate, position })));
}

/** Postgres 23505, whether pg raised it directly or drizzle wrapped it as the cause. */
function isUniqueViolation(e: unknown): boolean {
  for (let err = e; typeof err === "object" && err !== null; err = (err as { cause?: unknown }).cause) {
    if ((err as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

export const pettyCashRepository: PettyCashPorts = {
  async listLedgerKeys(userId) {
    return db.select({ id: ledgers.id, date: ledgers.date, number: ledgers.number }).from(ledgers).where(eq(ledgers.userId, userId));
  },

  async setInitialBalance(userId, amount) {
    await db
      .insert(accounts)
      .values({ userId, initialBalance: amount })
      .onConflictDoUpdate({ target: accounts.userId, set: { initialBalance: amount } });
  },

  async insertLedger(userId, values) {
    try {
      const [row] = await db.insert(ledgers).values({ userId, ...values }).returning({ id: ledgers.id });
      return row;
    } catch (e) {
      if (isUniqueViolation(e)) throw new LedgerNumberTakenError();
      throw e;
    }
  },

  async updateLedger(userId, id, values) {
    const rows = await db
      .update(ledgers)
      .set(values)
      .where(and(eq(ledgers.id, id), eq(ledgers.userId, userId)))
      .returning({ id: ledgers.id });
    return rows.length === 1;
  },

  async findLedger(userId, id) {
    const [row] = await db
      .select({ id: ledgers.id, date: ledgers.date })
      .from(ledgers)
      .where(and(eq(ledgers.id, id), eq(ledgers.userId, userId)))
      .limit(1);
    return row ?? null;
  },

  async deleteLedger(userId, id) {
    const files = await db
      .select({ path: expenses.attachmentPath })
      .from(expenses)
      .innerJoin(ledgers, eq(ledgers.id, expenses.ledgerId))
      .where(and(eq(ledgers.id, id), eq(ledgers.userId, userId)));
    const rows = await db
      .delete(ledgers)
      .where(and(eq(ledgers.id, id), eq(ledgers.userId, userId)))
      .returning({ id: ledgers.id });
    if (rows.length === 0) return null;
    return files.flatMap((f) => (f.path ? [f.path] : []));
  },

  async findVehicleByPlate(plate) {
    const [vehicle] = await db
      .select({ id: schema.vehicles.id, plate: schema.vehicles.plate })
      .from(schema.vehicles)
      .where(eq(schema.vehicles.plate, plate))
      .limit(1);
    return vehicle ?? null;
  },

  listOwners: loadOwnerOptions,

  async listFleet() {
    return db.select({ id: schema.vehicles.id, plate: schema.vehicles.plate }).from(schema.vehicles).orderBy(asc(schema.vehicles.plate));
  },

  listSuppliers: loadSuppliers,

  async listInvoiceNumbers(userId, nit, excludeExpenseId) {
    const rows = await db
      .select({ invoiceNumber: expenses.invoiceNumber })
      .from(expenses)
      .innerJoin(ledgers, eq(ledgers.id, expenses.ledgerId))
      .where(
        and(
          eq(ledgers.userId, userId),
          eq(expenses.nit, nit),
          excludeExpenseId === undefined ? undefined : ne(expenses.id, excludeExpenseId),
        ),
      );
    return rows.map((r) => r.invoiceNumber);
  },

  async insertExpense(ledgerId, values) {
    const { attachment, logbook, extraVehicles: extras, ...rest } = values;
    return db.transaction(async (tx) => {
      const [row] = await tx
        .insert(expenses)
        // An EFK typed in the form is a person's; the SysCafé sync sets its own links later.
        .values({ ledgerId, ...rest, efkSource: rest.efk ? "manual" : null, ...attachmentColumns(attachment) })
        .returning({ id: expenses.id });
      if (extras && extras.length > 0) await syncExtraVehicles(tx, row.id, extras);
      if (logbook) await syncLogbook(tx, row.id, logbook);
      return { id: row.id };
    });
  },

  async findExpense(userId, id) {
    const [row] = await db
      .select({
        id: expenses.id,
        ledgerId: expenses.ledgerId,
        attachmentPath: expenses.attachmentPath,
        needsReview: expenses.needsReview,
      })
      .from(expenses)
      .innerJoin(ledgers, eq(ledgers.id, expenses.ledgerId))
      .where(and(eq(expenses.id, id), eq(ledgers.userId, userId)))
      .limit(1);
    if (!row) return null;
    const entries = await db.select({ vehicleId: services.vehicleId }).from(services).where(eq(services.pettyCashExpenseId, id));
    return { ...row, logbookVehicleIds: entries.map((e) => e.vehicleId) };
  },

  async updateExpense(id, values) {
    const { attachment, logbook, extraVehicles: extras, ...rest } = values;
    return db.transaction(async (tx) => {
      const rows = await tx
        .update(expenses)
        .set({ ...rest, efkSource: efkSourceAfterEdit(rest.efk), ...(attachment === undefined ? {} : attachmentColumns(attachment)) })
        .where(eq(expenses.id, id))
        .returning({ id: expenses.id });
      if (rows.length !== 1) return false;
      if (extras !== undefined) await syncExtraVehicles(tx, id, extras);
      if (logbook !== undefined) await syncLogbook(tx, id, logbook);
      return true;
    });
  },

  async findVehicleStatus(id) {
    const [row] = await db.select({ status: schema.vehicles.status }).from(schema.vehicles).where(eq(schema.vehicles.id, id)).limit(1);
    return row?.status ?? null;
  },

  async findUnlinkedService({ vehicleId, date, price }) {
    const [row] = await db
      .select({
        id: services.id,
        date: services.date,
        kind: services.kind,
        description: services.description,
        provider: services.provider,
        price: services.price,
        km: services.km,
      })
      .from(services)
      .where(and(eq(services.vehicleId, vehicleId), eq(services.date, date), eq(services.price, price), isNull(services.pettyCashExpenseId)))
      .orderBy(asc(services.id))
      .limit(1);
    return row ?? null;
  },

  async deleteExpense(id) {
    const rows = await db.delete(expenses).where(eq(expenses.id, id)).returning({ id: expenses.id });
    return rows.length === 1;
  },

  async upsertSupplier(supplier) {
    await db
      .insert(suppliers)
      .values(supplier)
      .onConflictDoUpdate({
        target: suppliers.nit,
        set: {
          // A blank name or responsibility must not erase the one already known for this NIT.
          supplierName: sql`coalesce(excluded.supplier_name, ${suppliers.supplierName})`,
          responsibilityType: sql`coalesce(excluded.responsibility_type, ${suppliers.responsibilityType})`,
          updatedAt: new Date(),
        },
      });
  },
};
