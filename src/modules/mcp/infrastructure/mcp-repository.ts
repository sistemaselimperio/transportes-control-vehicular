import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { parseRole } from "@/lib/permissions";
import { loadClientRows } from "@/modules/clients/infrastructure/client-repository";
import { loadBoxAuthors, loadBoxContents, loadBoxInputs } from "@/modules/daily-cash/infrastructure/daily-cash-repository";
import { loadBalanceRows, loadLoadRows } from "@/modules/loads/infrastructure/load-repository";
import { findVehicleIdByPlate, loadServiceRows, summarizeServices } from "@/modules/logbook/infrastructure/logbook-repository";
import { loadKgPerBag, loadOrderRows } from "@/modules/orders/infrastructure/order-repository";
import { loadExpensesWithoutEfk, loadPendingEfks } from "@/modules/petty-cash/infrastructure/efk-repository";
import { loadLedgerFigures, loadLedgerSheet, loadReviewCounts, loadVehicleOptions } from "@/modules/petty-cash/infrastructure/petty-cash-repository";
import { turnActorOf } from "@/modules/turns/application/turn-actor";
import { loadClientsLastArrival } from "@/modules/turns/infrastructure/client-arrival-repository";
import { loadAssignableVehicles, loadDayByDate, loadDaysBetween, loadTurnRowsByDay, turnRepository } from "@/modules/turns/infrastructure/turn-repository";
import type { CashMcpRepository } from "../application/cash-mcp-queries";
import type { LogbookMcpRepository } from "../application/logbook-mcp-queries";
import type { McpUser } from "../application/mcp-access";
import type { OrdersLoadsMcpRepository } from "../application/orders-loads-mcp-queries";
import type { McpRepository } from "../application/turn-mcp-queries";

/** Only reads: none of the functions wired here writes. */
export const mcpRepository: McpRepository & CashMcpRepository & LogbookMcpRepository & OrdersLoadsMcpRepository = {
  loadOrderRows,
  loadKgPerBag,
  loadLoadRows,
  loadBalanceRows,
  loadClientRows,
  loadDayByDate,
  loadDaysBetween,
  loadTurnRowsByDay,
  async findTurnDayId(turnId) {
    return (await turnRepository.findTurn(turnId))?.turnDayId ?? null;
  },
  loadAssignableVehicles,
  loadClientsLastArrival,
  loadLedgerFigures,
  loadReviewCounts,
  loadLedgerSheet,
  async loadExpenseDates(expenseIds) {
    if (expenseIds.length === 0) return new Map();
    const { pettyCashExpenses: expenses } = schema;
    const rows = await db
      .select({ id: expenses.id, createdAt: expenses.createdAt })
      .from(expenses)
      .where(inArray(expenses.id, [...expenseIds]));
    return new Map(rows.map((r) => [r.id, r.createdAt]));
  },
  loadPendingEfks,
  loadExpensesWithoutEfk,
  loadBoxInputs,
  loadBoxContents,
  loadBoxAuthors,
  async loadPlates() {
    return (await loadVehicleOptions()).map((v) => v.plate);
  },
  findVehicleIdByPlate,
  loadServiceRows,
  summarizeServices,
};

/** The user a token belongs to, with today's role and flags: a token never carries permissions. */
export async function loadMcpUser(userId: string): Promise<McpUser | null> {
  const { user } = schema;
  const [row] = await db
    .select({
      id: user.id,
      role: user.role,
      canAdminTurns: user.canAdminTurns,
      canEnturn: user.canEnturn,
      requiresClientLocation: user.requiresClientLocation,
      requiresCompanyPoint: user.requiresCompanyPoint,
      hasPettyCash: user.hasPettyCash,
      hasDailyCash: user.hasDailyCash,
      dailyCashMemberOf: user.dailyCashMemberOf,
    })
    .from(user)
    .where(eq(user.id, userId));
  if (!row) return null;
  return {
    actor: turnActorOf({ user: row }),
    role: parseRole(row.role),
    hasPettyCash: row.hasPettyCash,
    hasDailyCash: row.hasDailyCash,
    dailyCashMemberOf: row.dailyCashMemberOf,
  };
}
