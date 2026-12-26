import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { parseRole } from "@/lib/permissions";
import { isReceiptPayUnit } from "@/modules/cotero-payments/domain/pay-unit";
import { loadClientRows } from "@/modules/clients/infrastructure/client-repository";
import { loadBoxAuthors, loadBoxContents, loadBoxInputs } from "@/modules/daily-cash/infrastructure/daily-cash-repository";
import { loadBalanceRows, loadLoadRows } from "@/modules/loads/infrastructure/load-repository";
import { inspectionSearch, listDailyReports, listVehicleDailyReports } from "@/modules/inspections/infrastructure/inspection-repository";
import { findVehicleIdByPlate, loadFuelRows, loadOilRows, loadServiceRows, loadTireRows, summarizeServices } from "@/modules/logbook/infrastructure/logbook-repository";
import { listTrailerTireEvents } from "@/modules/trailer-tires/infrastructure/tire-event-repository";
import { loadKgPerBag, loadOrderRows } from "@/modules/orders/infrastructure/order-repository";
import { loadCompanies } from "@/modules/human-resources/infrastructure/hr-repository";
import { loadEntitlements, loadHolidays } from "@/modules/human-resources/infrastructure/novelty-repository";
import { loadExpensesWithoutEfk, loadPendingEfks } from "@/modules/petty-cash/infrastructure/efk-repository";
import { loadLedgerFigures, loadLedgerSheet, loadReviewCounts, loadVehicleOptions } from "@/modules/petty-cash/infrastructure/petty-cash-repository";
import { turnActorOf } from "@/modules/turns/application/turn-actor";
import { loadClientsLastArrival } from "@/modules/turns/infrastructure/client-arrival-repository";
import { loadAssignableVehicles, loadDayByDate, loadDaysBetween, loadTurnRowsByDay, turnRepository } from "@/modules/turns/infrastructure/turn-repository";
import type { CashMcpRepository } from "../application/cash-mcp-queries";
import type { CoteroMcpRepository, CoteroReceiptMcpRow } from "../application/cotero-mcp-queries";
import { DRIVER_CONDITION_ITEM_IDS } from "../application/fleet-mcp-queries";
import type { FleetDriverRow, FleetInspectionRow, FleetInspectionScope, FleetMcpRepository, FleetVehicle } from "../application/fleet-mcp-queries";
import type { HrAbsenceRow, HrAbsenceScope, HrDocumentRow, HrMcpRepository } from "../application/hr-mcp-queries";
import type { LogbookMcpRepository } from "../application/logbook-mcp-queries";
import type { MaintenanceMcpRepository } from "../application/maintenance-mcp-queries";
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

/*
 * Fleet: as with human resources, the loaders of the app also read contact, identity, signature, owner and
 * engine data, so these reads select only what the MCP server may answer.
 */
async function loadFleetVehicles(today: string): Promise<FleetVehicle[]> {
  const { vehicles, vehicleClasses, driverAssignments, drivers, vehicleDocuments: documents, vehicleTaxes: taxes, oilChanges: oil } = schema;
  const [rows, assigned, documentRows, taxRows, oilRows] = await Promise.all([
    db
      .select({
        id: vehicles.id,
        plate: vehicles.plate,
        status: vehicles.status,
        odometerWorking: vehicles.odometerWorking,
        currentKm: vehicles.currentKm,
        oilMode: vehicles.oilMode,
        capacity: vehicles.capacity,
        towingVehicleId: vehicles.towingVehicleId,
        className: vehicleClasses.name,
        oilIntervalKm: vehicleClasses.oilIntervalKm,
        oilIntervalMonths: vehicleClasses.oilIntervalMonths,
        documentsDefaultNotApplicable: vehicleClasses.documentsDefaultNotApplicable,
      })
      .from(vehicles)
      .innerJoin(vehicleClasses, eq(vehicles.classId, vehicleClasses.id))
      .orderBy(asc(vehicles.plate)),
    db
      .select({ vehicleId: driverAssignments.vehicleId, name: drivers.name })
      .from(driverAssignments)
      .innerJoin(drivers, eq(driverAssignments.driverId, drivers.id))
      .where(isNull(driverAssignments.toDate))
      .orderBy(asc(driverAssignments.id)),
    db
      .select({ vehicleId: documents.vehicleId, type: documents.type, kind: documents.policyKind, expiresOn: documents.expiresOn, notApplicable: documents.notApplicable })
      .from(documents)
      .orderBy(asc(documents.id)),
    db.select({ vehicleId: taxes.vehicleId, kind: taxes.kind, year: taxes.year }).from(taxes).orderBy(asc(taxes.id)),
    db
      .select({ vehicleId: oil.vehicleId, date: oil.date, km: oil.km, nextKm: oil.nextKm, nextDate: oil.nextDate, intervalKm: oil.intervalKm, intervalMonths: oil.intervalMonths })
      .from(oil)
      .orderBy(asc(oil.date), asc(oil.id)),
  ]);

  // The rows arrive oldest first, so the latest one of each key wins.
  const driverOf = new Map(assigned.map((r) => [r.vehicleId, r.name]));
  const documentOf = new Map(documentRows.map((d) => [`${d.vehicleId}:${d.type}`, d]));
  const taxOf = new Map(taxRows.map((t) => [t.vehicleId, t]));
  const oilOf = new Map(oilRows.map((o) => [o.vehicleId, o]));
  const plateOf = new Map(rows.map((r) => [r.id, r.plate]));
  const trailerOf = new Map(rows.flatMap((r) => (r.towingVehicleId === null ? [] : [[r.towingVehicleId, r.plate] as const])));
  const document = (vehicleId: number, type: "SOAT" | "TECNO" | "POLICY") => {
    const d = documentOf.get(`${vehicleId}:${type}`);
    return d ? { kind: d.kind, expiresOn: d.expiresOn, notApplicable: d.notApplicable } : null;
  };

  return rows.map((r) => {
    const name = driverOf.get(r.id);
    const tax = taxOf.get(r.id);
    const last = oilOf.get(r.id);
    return {
      vehicle: {
        id: r.id,
        plate: r.plate,
        status: r.status,
        odometerWorking: r.odometerWorking,
        currentKm: r.currentKm,
        oilMode: r.oilMode,
        brandLine: null,
        municipality: null,
        serviceType: "PARTICULAR",
        notes: null,
      },
      classInfo: {
        name: r.className,
        oilIntervalKm: r.oilIntervalKm,
        oilIntervalMonths: r.oilIntervalMonths,
        documentsDefaultNotApplicable: r.documentsDefaultNotApplicable,
      },
      owner: null,
      driver: name === undefined ? null : { name, phone: null },
      policy: document(r.id, "POLICY"),
      soat: document(r.id, "SOAT"),
      tecno: document(r.id, "TECNO"),
      tax: tax ? { kind: tax.kind, year: tax.year } : null,
      lastOil: last
        ? { date: last.date, km: last.km, nextKm: last.nextKm, nextDate: last.nextDate, intervalKm: last.intervalKm, intervalMonths: last.intervalMonths }
        : null,
      technical: {
        capacity: r.capacity,
        registrationDate: null,
        modelYear: null,
        engineNumber: null,
        chassisNumber: null,
        serialNumber: null,
        bodyType: null,
        fuelType: null,
        engineDisplacement: null,
        grossWeightKg: null,
        color: null,
      },
      fileCategories: [],
      today,
      trailerPlate: trailerOf.get(r.id) ?? null,
      towedByPlate: r.towingVehicleId === null ? null : (plateOf.get(r.towingVehicleId) ?? null),
    };
  });
}

async function loadFleetDrivers(): Promise<FleetDriverRow[]> {
  const { drivers, driverAssignments, vehicles } = schema;
  const [rows, assigned] = await Promise.all([
    db.select({ id: drivers.id, name: drivers.name, status: drivers.status }).from(drivers),
    db
      .select({ driverId: driverAssignments.driverId, plate: vehicles.plate })
      .from(driverAssignments)
      .innerJoin(vehicles, eq(driverAssignments.vehicleId, vehicles.id))
      .where(isNull(driverAssignments.toDate))
      .orderBy(asc(vehicles.plate)),
  ]);
  return rows.map((d) => ({ name: d.name, status: d.status, plates: assigned.filter((a) => a.driverId === d.id).map((a) => a.plate) }));
}

/** Never the national id nor the signature. */
async function loadFleetInspections({ vehicleId, date, search }: FleetInspectionScope, limit: number): Promise<FleetInspectionRow[]> {
  const t = schema.preoperationalInspections;
  return db
    .select({
      vehicleId: t.vehicleId,
      inspectionDate: t.inspectionDate,
      inspectionTime: t.inspectionTime,
      plate: t.plate,
      trailerPlate: t.trailerPlate,
      driverName: t.driverName,
      hasCriticalFailure: t.hasCriticalFailure,
      answers: t.answers,
      exitDecision: t.exitDecision,
      exitAuthorizedTime: t.exitAuthorizedTime,
      closureDate: t.closureDate,
      closureWorkOrder: t.closureWorkOrder,
      closureAction: t.closureAction,
      closureResponsible: t.closureResponsible,
    })
    .from(t)
    .where(
      and(
        vehicleId === undefined ? undefined : or(eq(t.vehicleId, vehicleId), eq(t.trailerVehicleId, vehicleId)),
        date ? eq(t.inspectionDate, date) : undefined,
        inspectionSearch(search, DRIVER_CONDITION_ITEM_IDS),
      ),
    )
    .orderBy(desc(t.inspectionDate), desc(t.inspectionTime), desc(t.createdAt))
    .limit(limit);
}

/** Never the cédula, the receipt file nor the driver: the loader of the app reads them all. */
async function loadCoteroReceipts(): Promise<CoteroReceiptMcpRow[]> {
  const { coteroReceipts: receipts, coteroSettlements: settlements } = schema;
  const rows = await db
    .select({
      id: receipts.id,
      receiptNumber: receipts.receiptNumber,
      date: receipts.date,
      coteroKey: receipts.coteroKey,
      coteroName: receipts.coteroName,
      vehiclePlate: receipts.vehiclePlate,
      trailerPlate: receipts.trailerPlate,
      privateVehicle: receipts.privateVehicle,
      payUnit: receipts.payUnit,
      tons: receipts.tons,
      bags: receipts.bags,
      tariffPerTon: receipts.tariffPerTon,
      tariffPerBag: receipts.tariffPerBag,
      amount: receipts.amount,
      status: receipts.status,
      settlementNumber: settlements.number,
    })
    .from(receipts)
    .leftJoin(settlements, eq(settlements.id, receipts.settlementId))
    .orderBy(desc(receipts.date), desc(receipts.id));
  return rows.map((r) => ({ ...r, payUnit: isReceiptPayUnit(r.payUnit) ? r.payUnit : "ton" }));
}

/** Only reads: none of the functions wired here writes. */
export const mcpRepository: McpRepository & CashMcpRepository & LogbookMcpRepository & OrdersLoadsMcpRepository & HrMcpRepository & FleetMcpRepository & CoteroMcpRepository & MaintenanceMcpRepository = {
  loadCoteroReceipts,
  loadOilChanges: (vehicleId, limit) => loadOilRows({ vehicleId }, limit),
  loadTireChanges: (vehicleId, limit) => loadTireRows({ vehicleId }, limit),
  loadFuelFills: (vehicleId, limit) => loadFuelRows({ vehicleId }, limit),
  loadTrailerTireEvents: (vehicleId) => listTrailerTireEvents(vehicleId),
  loadFleetVehicles,
  loadFleetDrivers,
  loadFleetInspections,
  loadFleetDailyReports: listDailyReports,
  loadFleetVehicleDailyReports: listVehicleDailyReports,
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
      hasCoteroPayments: user.hasCoteroPayments,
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
    hasCoteroPayments: row.hasCoteroPayments,
    dailyCashMemberOf: row.dailyCashMemberOf,
    // Only the access token of a request grants writes.
    canWriteTurns: false,
  };
}
