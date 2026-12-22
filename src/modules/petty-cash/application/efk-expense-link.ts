/**
 * Links the pending SysCafé EFKs to an expense when the expense is saved. The sync only looks at an EFK
 * when it arrives or changes, so an expense that became matchable afterwards (completed or edited by the
 * user) would never get its EFK. This runs the same matching rule as the sync, from the expense's side.
 */
import { daysBetween, todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { efkLinkWindow, matchEfk, nitsMatch } from "../domain/efk-matching";
import { normalizeNit } from "../domain/nit";
import { EFK_RECENT_DAYS, type EfkPorts, type EfkRecord } from "./efk-sync";

const DAY_MS = 86_400_000;

/** The part of a saved expense the link needs. */
export interface ExpenseForEfkLink {
  id: number;
  nit: string | null;
  value: number | null;
  efk: string | null;
  createdAt: Date;
}

export interface EfkExpenseLinkPorts extends Pick<EfkPorts, "listCandidates" | "linkExpenses"> {
  findExpenseForEfkLink(expenseId: number): Promise<ExpenseForEfkLink | null>;
  /**
   * The EFKs that no expense carries yet: not annulled, not blocked by a person, dated on or after `since`,
   * whose NIT is this one or this one without its check digit. Oldest first.
   */
  listPendingEfks(nit: string, since: IsoDate): Promise<EfkRecord[]>;
}

export interface EfkExpenseLinkOptions {
  /** The kill switch `SYSCAFE_EFK_AUTOLINK`, already resolved. */
  autoLink: boolean;
  today: IsoDate;
}

export function createEfkExpenseLink(ports: EfkExpenseLinkPorts) {
  return {
    /**
     * Looks for pending EFKs that could belong to a saved expense without one and links the first that
     * matches unambiguously, with the same rule as the sync. Returns how many expenses it linked.
     */
    async linkPendingEfksForExpense(expenseId: number, options: EfkExpenseLinkOptions): Promise<{ linked: number }> {
      const none = { linked: 0 };
      if (!options.autoLink) return none;
      const expense = await ports.findExpenseForEfkLink(expenseId);
      if (!expense || (expense.efk ?? "").trim() !== "" || expense.value === null) return none;
      const nit = normalizeNit(expense.nit ?? "");
      if (nit === "") return none;

      const since = todayInBogota(new Date(new Date(`${options.today}T12:00:00-05:00`).getTime() - EFK_RECENT_DAYS * DAY_MS));
      let linked = 0;
      for (const efk of await ports.listPendingEfks(nit, since)) {
        if (efk.annulled || daysBetween(efk.date, options.today) > EFK_RECENT_DAYS || !nitsMatch(expense.nit, efk.nit)) continue;
        const window = efkLinkWindow(efk);
        if (expense.createdAt < window.from || expense.createdAt > window.to) continue;

        const match = matchEfk(efk, await ports.listCandidates(efk.nit, window));
        if (match.kind !== "linked") continue;
        const count = await ports.linkExpenses(efk.number, match.expenseIds);
        linked += count;
        if (count > 0 && match.expenseIds.includes(expenseId)) break;
      }
      return { linked };
    },
  };
}

export type EfkExpenseLink = ReturnType<typeof createEfkExpenseLink>;

/**
 * Runs the link for the expenses a save just wrote. It must never change the outcome of the save: a
 * failure is logged and swallowed, and the remaining expenses are still tried.
 */
export async function linkPendingEfksSafely(
  link: Pick<EfkExpenseLink, "linkPendingEfksForExpense">,
  expenseIds: ReadonlyArray<number | null | undefined>,
  options: EfkExpenseLinkOptions,
  log: (message: string, error: unknown) => void = console.error,
): Promise<void> {
  for (const id of expenseIds) {
    if (id === null || id === undefined) continue;
    try {
      await link.linkPendingEfksForExpense(id, options);
    } catch (e) {
      log("efk link after save failed", e);
    }
  }
}
