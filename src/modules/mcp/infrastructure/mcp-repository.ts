import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { parseRole } from "@/lib/permissions";
import { loadClientRows } from "@/modules/clients/infrastructure/client-repository";
import { loadBoxAuthors, loadBoxContents, loadBoxInputs } from "@/modules/daily-cash/infrastructure/daily-cash-repository";
import { loadBalanceRows, loadLoadRows } from "@/modules/loads/infrastructure/load-repository";
import { findVehicleIdByPlate, loadServiceRows, summarizeServices } from "@/modules/logbook/infrastructure/logbook-repository";
import { loadKgPerBag, loadOrderRows } from "@/modules/orders/infrastructure/order-repository";
import { loadCompanies } from "@/modules/human-resources/infrastructure/hr-repository";
import { loadEntitlements, loadHolidays } from "@/modules/human-resources/infrastructure/novelty-repository";
import { loadExpensesWithoutEfk, loadPendingEfks } from "@/modules/petty-cash/infrastructure/efk-repository";
import { loadLedgerFigures, loadLedgerSheet, loadReviewCounts, loadVehicleOptions } from "@/modules/petty-cash/infrastructure/petty-cash-repository";
import { turnActorOf } from "@/modules/turns/application/turn-actor";
import { loadClientsLastArrival } from "@/modules/turns/infrastructure/client-arrival-repository";
import { loadAssignableVehicles, loadDayByDate, loadDaysBetween, loadTurnRowsByDay, turnRepository } from "@/modules/turns/infrastructure/turn-repository";
import type { CashMcpRepository } from "../application/cash-mcp-queries";
import type { HrAbsenceRow, HrAbsenceScope, HrDocumentRow, HrMcpRepository } from "../application/hr-mcp-queries";
import type { LogbookMcpRepository } from "../application/logbook-mcp-queries";
import type { McpUser } from "../application/mcp-access";
import type { OrdersLoadsMcpRepository } from "../application/orders-loads-mcp-queries";
import type { McpRepository } from "../application/turn-mcp-queries";

/*
 * Human resources: these reads select only the columns the MCP server may answer. The loaders of the
 * app also read identity, bank, health and document data, so they are not reused.
 */
async function loadHrEmployees(id?: string) {
  const { employees } = schema;
  return db
    .select({
      id: employees.id,
      fullName: employees.fullName,
      companyId: employees.companyId,
      position: employees.position,
      hireDate: employees.hireDate,
      contractStartDate: employees.contractStartDate,
      contractEndDate: employees.contractEndDate,
      contractType: employees.contractType,
      exitDate: employees.exitDate,
      status: employees.status,
    })
    .from(employees)
    .where(id === undefined ? undefined : eq(employees.id, id))
    .orderBy(asc(employees.fullName));
}

async function loadHrAbsences({ employeeId, overlapping }: HrAbsenceScope): Promise<HrAbsenceRow[]> {
  const { incapacities, leaves, licenses, vacations } = schema;
  const where = (t: { employeeId: AnyPgColumn; startDate: AnyPgColumn; endDate: AnyPgColumn }) =>
    and(
      employeeId ? eq(t.employeeId, employeeId) : undefined,
      overlapping ? lte(t.startDate, overlapping.to) : undefined,
      overlapping ? gte(t.endDate, overlapping.from) : undefined,
    );
  const dates = (t: typeof incapacities | typeof leaves | typeof licenses | typeof vacations) => ({ employeeId: t.employeeId, startDate: t.startDate, endDate: t.endDate });
  const [sick, permits, licensed, rested] = await Promise.all([
    db.select(dates(incapacities)).from(incapacities).where(where(incapacities)),
    db.select({ ...dates(leaves), type: leaves.type, days: leaves.days }).from(leaves).where(where(leaves)),
    db.select({ ...dates(licenses), days: licenses.days }).from(licenses).where(where(licenses)),
    db.select({ ...dates(vacations), year: vacations.year, days: vacations.days }).from(vacations).where(where(vacations)),
  ]);
  const none = { leaveType: null, year: null };
  // The numeric day counts come back from node-postgres as text.
  return [
    ...sick.map((r) => ({ ...r, ...none, category: "incapacidad" as const, days: null })),
    ...permits.map(({ type, days, ...r }) => ({ ...r, ...none, category: "permiso" as const, leaveType: type, days: Number(days) })),
    ...licensed.map((r) => ({ ...r, ...none, category: "licencia" as const, days: Number(r.days) })),
    ...rested.map((r) => ({ ...r, leaveType: null, category: "vacaciones" as const, days: Number(r.days) })),
  ];
}

async function loadHrTerminations({ from, to }: { from?: string; to?: string }) {
  const { terminations } = schema;
  return db
    .select({ employeeId: terminations.employeeId, type: terminations.type, exitDate: terminations.exitDate })
    .from(terminations)
    .where(and(from ? gte(terminations.exitDate, from) : undefined, to ? lte(terminations.exitDate, to) : undefined));
}

async function loadHrDocuments(): Promise<HrDocumentRow[]> {
  const { generatedDocuments: history, sharedLiquidations: shared } = schema;
  const [generated, sent] = await Promise.all([
    db.select({ kind: history.kind, employeeName: history.employeeName, createdAt: history.createdAt, updatedAt: history.updatedAt }).from(history),
    db
      // Whether it is signed, not the signature.
      .select({ kind: shared.kind, employeeName: shared.employeeName, createdAt: shared.createdAt, signedAt: shared.signedAt })
      .from(shared),
  ]);
  return [
    ...generated.map((r) => ({ ...r, origin: "historial" as const, signedAt: null })),
    ...sent.map((r) => ({ ...r, origin: "firma" as const, updatedAt: null })),
  ];
}

/** Only reads: none of the functions wired here writes. */
export const mcpRepository: McpRepository & CashMcpRepository & LogbookMcpRepository & OrdersLoadsMcpRepository & HrMcpRepository = {
  loadHrCompanies: loadCompanies,
  loadHrEmployees,
  loadHrAbsences,
  loadHrHolidays: loadHolidays,
  loadHrEntitlements: loadEntitlements,
  loadHrTerminations,
  loadHrDocuments,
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
      hasHumanResources: user.hasHumanResources,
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
    hasHumanResources: row.hasHumanResources,
    dailyCashMemberOf: row.dailyCashMemberOf,
  };
}
