/**
 * Sync of the EFK vouchers of SysCafé into the app. A local agent posts the headers; each one is stored
 * and, when it matches unambiguously the expenses the users registered, linked to them.
 */
import { daysBetween, type IsoDate } from "@/modules/shared/domain/dates";
import {
  efkLinkWindow,
  extractPlates,
  matchEfk,
  normalizeEfkNumber,
  type EfkCandidate,
} from "../domain/efk-matching";
import { normalizeNit } from "../domain/nit";

/** An EFK header as the agent sends it. */
export interface EfkRow {
  /** As SysCafé numbers it, usually with leading zeros. */
  number: string;
  date: IsoDate;
  nit: string;
  value: number;
  detail: string;
  annulled: boolean;
  recordedAt: Date | null;
}

/** An EFK as it is stored: normalized, with the plates parsed out of the detail. */
export interface EfkRecord {
  number: string;
  date: IsoDate;
  nit: string;
  value: number;
  detail: string;
  plates: string[];
  annulled: boolean;
  recordedAt: Date | null;
}

export interface EfkSyncResult {
  received: number;
  upserted: number;
  linked: number;
  unlinked: number;
}

export interface EfkPorts {
  /** Inserts or updates by number; per record, whether anything changed and whether a person blocked its auto-link. */
  upsertEfks(records: EfkRecord[]): Promise<Array<{ changed: boolean; autoLinkBlocked: boolean }>>;
  /** Which of these EFK numbers are already on some expense. */
  listLinkedNumbers(numbers: string[]): Promise<Set<string>>;
  /** Expenses of any ledger without EFK, registered in the window, whose NIT is this one or has one more digit. */
  listCandidates(nit: string, window: { from: Date; to: Date }): Promise<EfkCandidate[]>;
  /** All or none: sets the EFK on the expenses that still have none, as linked from SysCafé. Returns how many were set. */
  linkExpenses(number: string, expenseIds: number[]): Promise<number>;
  /** Clears the EFK of the expenses that carry it as linked from SysCafé (never a typed one). Returns how many. */
  unlinkSyscafe(number: string): Promise<number>;
}

/** An EFK older than this is stored but no longer searched for expenses: the office registers them within days. */
export const EFK_RECENT_DAYS = 45;

/** The kill switch `SYSCAFE_EFK_AUTOLINK`: only "off" disables linking; unset or anything else keeps it on. */
export function isAutoLinkEnabled(envValue: string | undefined): boolean {
  return envValue?.trim().toLowerCase() !== "off";
}

export function toEfkRecord(row: EfkRow): EfkRecord {
  return {
    number: normalizeEfkNumber(row.number),
    date: row.date,
    nit: normalizeNit(row.nit),
    value: row.value,
    detail: row.detail.trim(),
    plates: extractPlates(row.detail),
    annulled: row.annulled,
    recordedAt: row.recordedAt,
  };
}

export function createEfkSync(ports: EfkPorts) {
  return {
    /**
     * Stores the EFKs (the last copy of a number wins) and links the ones that are not annulled, not
     * linked yet, not blocked by a person and recent, when `autoLink` is on. An annulled one releases
     * the expenses it had linked.
     */
    async syncEfks(rows: readonly EfkRow[], options: { autoLink: boolean; today: IsoDate }): Promise<EfkSyncResult> {
      const byNumber = new Map<string, EfkRecord>();
      for (const row of rows) {
        const record = toEfkRecord(row);
        byNumber.set(record.number, record);
      }
      const records = [...byNumber.values()];
      const result: EfkSyncResult = { received: rows.length, upserted: 0, linked: 0, unlinked: 0 };
      if (records.length === 0) return result;

      const stored = await ports.upsertEfks(records);
      result.upserted = stored.filter((s) => s.changed).length;

      const alreadyLinked = options.autoLink ? await ports.listLinkedNumbers(records.filter((r) => !r.annulled).map((r) => r.number)) : new Set<string>();

      for (const [i, record] of records.entries()) {
        if (record.annulled) {
          result.unlinked += await ports.unlinkSyscafe(record.number);
          continue;
        }
        if (!options.autoLink || stored[i].autoLinkBlocked) continue;
        if (alreadyLinked.has(record.number)) {
          // SysCafé edits a header in place (value, NIT, detail): its SysCafé links may no longer fit, so
          // they are released and matched again. Links a person made by hand are never released.
          if (!stored[i].changed) continue;
          const released = await ports.unlinkSyscafe(record.number);
          result.unlinked += released;
          if (released === 0) continue;
        }
        if (daysBetween(record.date, options.today) > EFK_RECENT_DAYS) continue;

        const candidates = await ports.listCandidates(record.nit, efkLinkWindow(record));
        const match = matchEfk(record, candidates);
        if (match.kind === "linked") result.linked += await ports.linkExpenses(record.number, match.expenseIds);
      }
      return result;
    },
  };
}

export type EfkSync = ReturnType<typeof createEfkSync>;
