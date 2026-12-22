import { and, asc, desc, eq, gte, inArray, isNull, like, lte, notExists, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { todayInBogota } from "@/modules/shared/domain/dates";
import type { EfkExpenseLinkPorts } from "../application/efk-expense-link";
import type { EfkPorts, EfkRecord } from "../application/efk-sync";
import type { EfkReconciliationPorts } from "../application/efk-reconciliation";
import type { ExpenseWithoutEfkRow, PendingEfkRow } from "../domain/petty-cash-rows";
import { loadExtraVehicleLabels } from "./petty-cash-repository";

const { syscafeEfk: efks, pettyCashExpenses: expenses, pettyCashLedgers: ledgers } = schema;

const DAY_MS = 86_400_000;

/** The EFKs the reconciliation lists are the ones of the last days; older ones were settled or are lost causes. */
export const PENDING_EFK_DAYS = 45;
/** An expense that can still be waiting for its EFK: the EFK window looks back 15 days from an EFK up to 45 days old. */
export const EXPENSE_WITHOUT_EFK_DAYS = 60;

const noEfk = or(isNull(expenses.efk), eq(expenses.efk, ""));

/** Rolls the transaction back when fewer rows than asked were written, so a link is all or none. */
class PartialWrite extends Error {}

function sameRecord(stored: typeof efks.$inferSelect, r: EfkRecord): boolean {
  return (
    stored.date === r.date &&
    stored.nit === r.nit &&
    stored.value === r.value &&
    stored.detail === r.detail &&
    stored.annulled === r.annulled &&
    stored.plates.join("|") === r.plates.join("|") &&
    (stored.recordedAt?.getTime() ?? null) === (r.recordedAt?.getTime() ?? null)
  );
}

const efkColumns = (r: EfkRecord) => ({
  date: r.date,
  nit: r.nit,
  value: r.value,
  detail: r.detail,
  plates: r.plates,
  annulled: r.annulled,
  recordedAt: r.recordedAt,
});

export const efkRepository: EfkPorts & EfkReconciliationPorts & EfkExpenseLinkPorts = {
  async upsertEfks(records) {
    const existing = await db
      .select()
      .from(efks)
      .where(inArray(efks.number, records.map((r) => r.number)));
    const byNumber = new Map(existing.map((e) => [e.number, e]));
    const toInsert: EfkRecord[] = [];
    const toUpdate: EfkRecord[] = [];
    const outcome = records.map((r) => {
      const stored = byNumber.get(r.number);
      if (!stored) {
        toInsert.push(r);
        return { changed: true, autoLinkBlocked: false };
      }
      if (sameRecord(stored, r)) return { changed: false, autoLinkBlocked: stored.autoLinkBlocked };
      toUpdate.push(r);
      return { changed: true, autoLinkBlocked: stored.autoLinkBlocked };
    });

    if (toInsert.length > 0) {
      await db
        .insert(efks)
        .values(toInsert.map((r) => ({ number: r.number, ...efkColumns(r) })))
        // Two syncs racing for the same new number: the later one just updates it.
        .onConflictDoUpdate({
          target: efks.number,
          set: {
            date: sql`excluded.date`,
            nit: sql`excluded.nit`,
            value: sql`excluded.value`,
            detail: sql`excluded.detail`,
            plates: sql`excluded.plates`,
            annulled: sql`excluded.annulled`,
            recordedAt: sql`excluded.recorded_at`,
            updatedAt: new Date(),
          },
        });
    }
    if (toUpdate.length > 0) {
      await db.transaction(async (tx) => {
        for (const r of toUpdate) {
          await tx
            .update(efks)
            .set({ ...efkColumns(r), syncedAt: new Date(), updatedAt: new Date() })
            .where(eq(efks.number, r.number));
        }
      });
    }
    return outcome;
  },

  async listLinkedNumbers(numbers) {
    if (numbers.length === 0) return new Set();
    const rows = await db.selectDistinct({ efk: expenses.efk }).from(expenses).where(inArray(expenses.efk, numbers));
    return new Set(rows.flatMap((r) => (r.efk ? [r.efk] : [])));
  },

  async listCandidates(nit, window) {
    const rows = await db
      .select({
        id: expenses.id,
        nit: expenses.nit,
        value: expenses.value,
        vehicleLabel: expenses.vehicleLabel,
        efk: expenses.efk,
        createdAt: expenses.createdAt,
      })
      .from(expenses)
      .where(
        and(
          noEfk,
          // The NIT as is, or with one more digit (the check digit).
          or(eq(expenses.nit, nit), like(expenses.nit, `${nit}_`)),
          gte(expenses.createdAt, window.from),
          lte(expenses.createdAt, window.to),
        ),
      );
    // An expense shared by several vehicles matches through any of its plates.
    const extras = await loadExtraVehicleLabels(rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, extraVehicles: extras.get(r.id) ?? [] }));
  },

  async findExpenseForEfkLink(expenseId) {
    const [row] = await db
      .select({ id: expenses.id, nit: expenses.nit, value: expenses.value, efk: expenses.efk, createdAt: expenses.createdAt })
      .from(expenses)
      .where(eq(expenses.id, expenseId))
      .limit(1);
    return row ?? null;
  },

  async listPendingEfks(nit, since) {
    // The EFK NIT is the expense one, or the expense one without its trailing check digit.
    const efkNits = nit.length > 1 ? [nit, nit.slice(0, -1)] : [nit];
    const rows = await db
      .select()
      .from(efks)
      .where(
        and(
          eq(efks.annulled, false),
          eq(efks.autoLinkBlocked, false),
          gte(efks.date, since),
          inArray(efks.nit, efkNits),
          notExists(db.select({ one: sql`1` }).from(expenses).where(eq(expenses.efk, efks.number))),
        ),
      )
      .orderBy(asc(efks.date), asc(sql`${efks.number}::numeric`));
    return rows.map((r) => ({
      number: r.number,
      date: r.date,
      nit: r.nit,
      value: r.value,
      detail: r.detail,
      plates: r.plates,
      annulled: r.annulled,
      recordedAt: r.recordedAt,
    }));
  },

  async linkExpenses(number, expenseIds) {
    try {
      return await db.transaction(async (tx) => {
        const rows = await tx
          .update(expenses)
          .set({ efk: number, efkSource: "syscafe" })
          .where(and(inArray(expenses.id, expenseIds), noEfk))
          .returning({ id: expenses.id });
        if (rows.length !== expenseIds.length) throw new PartialWrite();
        return rows.length;
      });
    } catch (e) {
      if (e instanceof PartialWrite) return 0;
      throw e;
    }
  },

  async unlinkSyscafe(number) {
    const rows = await db
      .update(expenses)
      .set({ efk: null, efkSource: null })
      .where(and(eq(expenses.efk, number), eq(expenses.efkSource, "syscafe")))
      .returning({ id: expenses.id });
    return rows.length;
  },

  async findEfk(number) {
    const [row] = await db.select({ number: efks.number, annulled: efks.annulled }).from(efks).where(eq(efks.number, number)).limit(1);
    return row ?? null;
  },

  async assignManual(userId, number, expenseIds) {
    try {
      return await db.transaction(async (tx) => {
        const rows = await tx
          .update(expenses)
          .set({ efk: number, efkSource: "manual" })
          .where(
            and(
              inArray(expenses.id, expenseIds),
              noEfk,
              inArray(expenses.ledgerId, db.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.userId, userId))),
            ),
          )
          .returning({ id: expenses.id });
        if (rows.length !== expenseIds.length) throw new PartialWrite();
        return rows.length;
      });
    } catch (e) {
      if (e instanceof PartialWrite) return 0;
      throw e;
    }
  },

  async unlinkSyscafeExpense(userId, expenseId) {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ efk: expenses.efk })
        .from(expenses)
        .where(
          and(
            eq(expenses.id, expenseId),
            eq(expenses.efkSource, "syscafe"),
            inArray(expenses.ledgerId, db.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.userId, userId))),
          ),
        )
        .for("update");
      if (!row) return false;
      await tx.update(expenses).set({ efk: null, efkSource: null }).where(eq(expenses.id, expenseId));
      // A person said this match was wrong: the sync must not link that EFK again by itself.
      if (row.efk) await tx.update(efks).set({ autoLinkBlocked: true, updatedAt: new Date() }).where(eq(efks.number, row.efk));
      return true;
    });
  },
};

/** The EFKs of the last days that are not annulled and that no expense carries. */
export async function loadPendingEfks(): Promise<PendingEfkRow[]> {
  const since = todayInBogota(new Date(Date.now() - PENDING_EFK_DAYS * DAY_MS));
  const rows = await db
    .select({ number: efks.number, date: efks.date, nit: efks.nit, value: efks.value, detail: efks.detail, plates: efks.plates })
    .from(efks)
    .where(and(eq(efks.annulled, false), gte(efks.date, since), notExists(db.select({ one: sql`1` }).from(expenses).where(eq(expenses.efk, efks.number)))))
    .orderBy(desc(efks.date), desc(sql`${efks.number}::numeric`))
    .limit(200);
  return rows;
}

/** The recent expenses of the user, with a value, that still have no EFK. */
export async function loadExpensesWithoutEfk(userId: string): Promise<ExpenseWithoutEfkRow[]> {
  const since = new Date(Date.now() - EXPENSE_WITHOUT_EFK_DAYS * DAY_MS);
  const rows = await db
    .select({
      id: expenses.id,
      detail: expenses.detail,
      nit: expenses.nit,
      value: expenses.value,
      vehicleLabel: expenses.vehicleLabel,
      supplierName: expenses.supplierName,
      ledgerNumber: ledgers.number,
      createdAt: expenses.createdAt,
    })
    .from(expenses)
    .innerJoin(ledgers, eq(ledgers.id, expenses.ledgerId))
    .where(and(eq(ledgers.userId, userId), noEfk, gte(expenses.createdAt, since), sql`${expenses.value} is not null`))
    .orderBy(desc(expenses.createdAt), desc(expenses.id))
    .limit(300);
  const extras = await loadExtraVehicleLabels(rows.map((r) => r.id));
  return rows.map(({ createdAt, ...r }) => ({ ...r, extraVehicles: extras.get(r.id) ?? [], registeredOn: todayInBogota(createdAt) }));
}
