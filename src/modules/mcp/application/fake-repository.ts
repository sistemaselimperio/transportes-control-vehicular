/** In-memory repository and builders for the MCP tests. */
import type { ClientRow } from "@/modules/clients/domain/client-row";
import type { LoadBalanceRow } from "@/modules/loads/domain/load-balance";
import type { LoadLineRow } from "@/modules/loads/domain/load-lines";
import type { LoadRow } from "@/modules/loads/domain/load-rules";
import type { OrderLineRow, OrderRow } from "@/modules/orders/domain/order-rules";
import type { ClientLastArrival } from "@/modules/turns/domain/client-alerts";
import type { TurnDayRow, TurnRow } from "@/modules/turns/domain/turn-board";
import type { StopRow } from "@/modules/turns/domain/turn-stops";
import type { BoxInput } from "@/modules/daily-cash/domain/box-balances";
import type { EntryRow } from "@/modules/daily-cash/domain/daily-cash-rows";
import type { ServiceRow } from "@/modules/logbook/domain/logbook";
import { computeLedgerChain } from "@/modules/petty-cash/domain/ledger-balances";
import type { ExpenseRow, ExpenseWithoutEfkRow, LedgerFigures, PendingEfkRow } from "@/modules/petty-cash/domain/petty-cash-rows";
import type { CashMcpRepository } from "./cash-mcp-queries";
import type { DailyReportRow } from "@/modules/inspections/domain/daily-report";
import { matchesQuery } from "@/modules/shared/domain/search-key";
import type { FleetDriverRow, FleetInspectionRow, FleetMcpRepository, FleetVehicle } from "./fleet-mcp-queries";
import type { EntitlementRecord } from "@/modules/human-resources/domain/novelty";
import type { HrAbsenceRow, HrDocumentRow, HrEmployeeRow, HrMcpRepository, HrTerminationRow } from "./hr-mcp-queries";
import type { LogbookMcpRepository, LogbookMcpScope } from "./logbook-mcp-queries";
import type { McpUser } from "./mcp-access";
import type { OrdersLoadsMcpRepository } from "./orders-loads-mcp-queries";
import type { McpRepository } from "./turn-mcp-queries";

export const mcpUser = (
  flags: { admin?: boolean; enturn?: boolean; role?: McpUser["role"]; userId?: string; pettyCash?: boolean; dailyCash?: boolean; memberOf?: string; humanResources?: boolean } = {},
): McpUser => ({
  // A role with no section of its own, so that a test only gets what it asks for.
  role: flags.role ?? "hr",
  actor: { userId: flags.userId ?? "u1", canAdmin: flags.admin ?? false, canEnturn: flags.enturn ?? false, requiresClientLocation: false, requiresCompanyPoint: false },
  hasPettyCash: flags.pettyCash ?? false,
  hasDailyCash: flags.dailyCash ?? false,
  dailyCashMemberOf: flags.memberOf ?? null,
  hasHumanResources: flags.humanResources ?? false,
});

export const expenseRow = (id: number, over: Partial<ExpenseRow> = {}): ExpenseRow => ({
  id,
  detail: `Gasto ${id}`,
  invoiceNumber: null,
  efk: null,
  efkSource: null,
  nit: "900",
  supplierName: "Ferretería",
  company: "EC1",
  responsibilityType: null,
  vehicleId: null,
  vehicleLabel: null,
  extraVehicles: [],
  value: 1000,
  attachment: null,
  needsReview: false,
  possibleDuplicate: false,
  logbook: null,
  ...over,
});

export const pendingEfk = (number: string): PendingEfkRow => ({ number, date: "2026-12-20", nit: "900", value: 1000, detail: "Repuesto", plates: ["TRN084"] });

export const expenseWithoutEfk = (id: number): ExpenseWithoutEfkRow => ({
  id,
  detail: `Gasto ${id}`,
  nit: "900",
  value: 1000,
  vehicleLabel: null,
  extraVehicles: [],
  supplierName: null,
  ledgerNumber: 2,
  registeredOn: "2026-12-20",
});

export const boxInput = (id: number, date: string, over: Partial<BoxInput> = {}): BoxInput => ({
  id,
  date,
  status: "open",
  openingBalance: null,
  manualIncomeTotal: 0,
  ec1Total: 0,
  egtTotal: 0,
  countedTotal: 0,
  ...over,
});

export const serviceRow = (id: number, over: Partial<ServiceRow> = {}): ServiceRow => ({
  id,
  plate: "TRN-084",
  date: "2026-12-20",
  driverName: null,
  kind: "PREVENTIVE",
  description: `Servicio ${id}`,
  provider: null,
  km: null,
  price: null,
  notes: null,
  pettyCash: null,
  ...over,
});

export const day = (id: number, date: string): TurnDayRow => ({
  id,
  date,
  opensAt: new Date(`${date}T12:00:00Z`),
  closesAt: new Date(`${date}T22:00:00Z`),
  earlyOpensAt: new Date(`${date}T12:00:00Z`),
  earlyClosesAt: new Date(`${date}T13:00:00Z`),
  dayWindowEnabled: true,
});

export const stop = (over: Partial<StopRow> = {}): StopRow => ({
  id: 1,
  position: 1,
  status: "activa",
  remissionNumber: null,
  destination: "Calle 1\nTunja - Boyacá",
  mapsUrl: null,
  weightTons: 10,
  hasFile: false,
  location: null,
  point: null,
  ...over,
});

export const turn = (id: number, over: Partial<TurnRow> = {}): TurnRow => ({
  id,
  status: "pendiente",
  vehicleId: null,
  plate: null,
  product: null,
  remissionNumber: null,
  destination: "Calle 1\nTunja - Boyacá",
  weightTons: 10,
  stops: [stop()],
  creatorRequiresClientLocation: false,
  creatorRequiresCompanyPoint: false,
  neededAt: null,
  departedAt: null,
  arrivedAt: null,
  estimatedDurationMinutes: null,
  notFulfilledReason: null,
  notes: null,
  hasFile: false,
  origin: "del_dia",
  createdBy: "u1",
  createdByName: "Ana",
  createdAt: new Date("2026-12-20T12:00:00Z"),
  ...over,
});

export const orderLine = (over: Partial<OrderLineRow> = {}): OrderLineRow => ({
  id: 1,
  clientId: 1,
  clientName: "Agropecuaria La Córdoba",
  locationId: 1,
  locationName: "El Prado",
  referenceId: 1,
  referenceName: "Lechera",
  referenceCode: "L1",
  supplier: "Italcol",
  bags: 100,
  ...over,
});

export const orderRow = (id: number, over: Partial<OrderRow> = {}): OrderRow => ({
  id,
  deliveryDate: "2026-12-23",
  timeWindow: null,
  note: null,
  status: "pendiente",
  deliveredAt: null,
  loads: [],
  partial: false,
  pendingSuppliers: ["Italcol"],
  lines: [orderLine()],
  ...over,
});

export const loadLine = (over: Partial<LoadLineRow> = {}): LoadLineRow => ({
  id: 1,
  orderId: 1,
  referenceId: 1,
  referenceName: "Lechera",
  referenceCode: "L1",
  tons: 4,
  cost: 1000,
  siesaNumber: "S1",
  orderNumber: "P1",
  ...over,
});

export const loadRow = (id: number, over: Partial<LoadRow> = {}): LoadRow => ({
  id,
  date: "2026-12-23",
  supplier: "Italcol",
  plate: "TRN-084",
  vehicleId: 1,
  tons: 4,
  cost: 1000,
  lines: [loadLine()],
  notes: null,
  orders: [],
  ...over,
});

export const balanceRow = (id: number, over: Partial<LoadBalanceRow> = {}): LoadBalanceRow => ({
  id,
  loadId: 1,
  orderId: 1,
  supplier: "Italcol",
  loadDate: "2026-12-23",
  bags: 30,
  scheduledDate: "2026-12-24",
  plate: null,
  trips: [],
  ...over,
});

export const clientRow = (id: number, over: Partial<ClientRow> = {}): ClientRow => ({
  id,
  name: `Cliente ${id}`,
  nit: null,
  phone: null,
  notes: null,
  locations: [],
  arrivalCount: 0,
  ...over,
});

export const fleetVehicle = (
  id: number,
  plate: string,
  over: Partial<Pick<FleetVehicle, "soat" | "tecno" | "policy" | "tax" | "trailerPlate" | "towedByPlate">> & {
    status?: FleetVehicle["vehicle"]["status"];
    className?: string;
    capacity?: number;
    currentKm?: number;
    driver?: string;
  } = {},
): FleetVehicle => ({
  vehicle: {
    id,
    plate,
    status: over.status ?? "ACTIVE",
    odometerWorking: true,
    currentKm: over.currentKm ?? null,
    brandLine: null,
    municipality: null,
    serviceType: "PUBLICO",
    notes: null,
    oilMode: "both",
  },
  classInfo: { name: over.className ?? "Tractocamión", oilIntervalKm: null, oilIntervalMonths: null, documentsDefaultNotApplicable: false },
  owner: null,
  driver: over.driver ? { name: over.driver, phone: null } : null,
  policy: over.policy ?? null,
  soat: over.soat ?? null,
  tecno: over.tecno ?? null,
  tax: over.tax ?? null,
  lastOil: null,
  technical: {
    registrationDate: null,
    modelYear: null,
    engineNumber: null,
    chassisNumber: null,
    serialNumber: null,
    bodyType: null,
    fuelType: null,
    capacity: over.capacity ?? null,
    engineDisplacement: null,
    grossWeightKg: null,
    color: null,
  },
  fileCategories: [],
  today: "2026-12-26",
  trailerPlate: over.trailerPlate ?? null,
  towedByPlate: over.towedByPlate ?? null,
});

export const fleetDriver = (name: string, over: Partial<FleetDriverRow> = {}): FleetDriverRow => ({ name, status: "ACTIVE", plates: [], ...over });

export const fleetInspection = (vehicleId: number, over: Partial<FleetInspectionRow> = {}): FleetInspectionRow => ({
  vehicleId,
  inspectionDate: "2026-12-26",
  inspectionTime: "06:00",
  plate: "TRN-084",
  trailerPlate: null,
  driverName: "Pedro Ruiz",
  hasCriticalFailure: false,
  answers: {},
  exitDecision: null,
  exitAuthorizedTime: null,
  closureDate: null,
  closureWorkOrder: null,
  closureAction: null,
  closureResponsible: null,
  ...over,
});

type FakeReport = DailyReportRow & { vehicleId: number; date: string };

export const fleetReport = (vehicleId: number, over: Partial<FakeReport> = {}): FakeReport => ({
  vehicleId,
  date: "2026-12-26",
  id: `${vehicleId}-${over.date ?? "2026-12-26"}`,
  plate: "TRN-084",
  vehiclePlate: "TRN-084",
  trailerPlate: "S-88490",
  driverName: "Pedro Ruiz",
  odometer: "120000",
  restHours: "8 horas",
  route: "Tunja - Bogotá",
  location: "Tunja",
  fuel: "No requiere tanqueo",
  pendingMaintenance: null,
  ...over,
});

export function fakeRepository(data: {
  fleet?: { vehicles?: FleetVehicle[]; drivers?: FleetDriverRow[]; inspections?: FleetInspectionRow[]; reports?: FakeReport[] };
  orders?: OrderRow[];
  loads?: LoadRow[];
  balances?: LoadBalanceRow[];
  clients?: ClientRow[];
  kgPerBag?: number;
  days?: TurnDayRow[];
  turns?: Record<number, TurnRow[]>;
  vehicles?: Array<{ id: number; plate: string; capacity: number | null; status: string }>;
  arrivals?: ClientLastArrival[];
  /** Petty cash by user id. */
  pettyCash?: Record<string, LedgerFigures & { reviewCounts?: Record<number, number>; expenses?: Record<number, ExpenseRow[]> }>;
  expenseDates?: Map<number, Date>;
  pendingEfks?: PendingEfkRow[];
  expensesWithoutEfk?: Record<string, ExpenseWithoutEfkRow[]>;
  /** Daily-cash boxes by owner id. */
  boxes?: Record<string, BoxInput[]>;
  boxContents?: Record<number, { entries: EntryRow[]; counts: Record<number, number> }>;
  boxAuthors?: Map<number, { createdBy: string | null; createdByName: string | null }>;
  plates?: string[];
  /** Services by vehicle id: the position of the plate in `plates`, from 1. */
  services?: Record<number, ServiceRow[]>;
  hr?: {
    companies?: Array<{ id: string; name: string }>;
    employees?: HrEmployeeRow[];
    absences?: HrAbsenceRow[];
    entitlements?: EntitlementRecord[];
    terminations?: HrTerminationRow[];
    documents?: HrDocumentRow[];
  };
} = {}): McpRepository & CashMcpRepository & LogbookMcpRepository & OrdersLoadsMcpRepository & HrMcpRepository & FleetMcpRepository {
  const days = data.days ?? [];
  const turns = data.turns ?? {};
  const plates = data.plates ?? [];
  const figuresOf = (userId: string) => data.pettyCash?.[userId] ?? { initialBalance: 0, ledgers: [] };
  const servicesIn = (scope: LogbookMcpScope) =>
    Object.entries(data.services ?? {})
      .filter(([id]) => scope.vehicleId === undefined || Number(id) === scope.vehicleId)
      .flatMap(([, list]) => list)
      .filter((s) => (!scope.from || s.date >= scope.from) && (!scope.to || s.date <= scope.to))
      .filter((s) => !scope.kind || s.kind === scope.kind)
      .filter((s) => !scope.search || s.description.toLowerCase().includes(scope.search.toLowerCase()))
      .sort((a, b) => b.date.localeCompare(a.date));
  return {
    async loadFleetVehicles() {
      return data.fleet?.vehicles ?? [];
    },
    async loadFleetDrivers() {
      return data.fleet?.drivers ?? [];
    },
    async loadFleetInspections({ vehicleId, date, search }, limit) {
      return (data.fleet?.inspections ?? [])
        .filter((i) => vehicleId === undefined || i.vehicleId === vehicleId)
        .filter((i) => !date || i.inspectionDate === date)
        .filter((i) => matchesQuery([i.driverName], search))
        .sort((a, b) => b.inspectionDate.localeCompare(a.inspectionDate))
        .slice(0, limit);
    },
    async loadFleetDailyReports(date) {
      return (data.fleet?.reports ?? []).filter((r) => r.date === date);
    },
    async loadFleetVehicleDailyReports(vehicleId, limit, search) {
      return (data.fleet?.reports ?? [])
        .filter((r) => r.vehicleId === vehicleId && matchesQuery([r.driverName, r.pendingMaintenance, r.route, r.location], search))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, limit)
        .map((r) => ({ ...r, createdAt: new Date(`${r.date}T15:00:00Z`) }));
    },
    async loadHrCompanies() {
      return data.hr?.companies ?? [];
    },
    async loadHrEmployees(id) {
      return (data.hr?.employees ?? []).filter((e) => id === undefined || e.id === id);
    },
    async loadHrAbsences({ employeeId, overlapping }) {
      return (data.hr?.absences ?? [])
        .filter((a) => !employeeId || a.employeeId === employeeId)
        .filter((a) => !overlapping || (a.startDate <= overlapping.to && a.endDate >= overlapping.from));
    },
    async loadHrHolidays() {
      return [];
    },
    async loadHrEntitlements(employeeId) {
      return (data.hr?.entitlements ?? []).filter((e) => e.employeeId === employeeId);
    },
    async loadHrTerminations({ from, to }) {
      return (data.hr?.terminations ?? []).filter((t) => (!from || t.exitDate >= from) && (!to || t.exitDate <= to));
    },
    async loadHrDocuments() {
      return data.hr?.documents ?? [];
    },
    async loadOrderRows(ids) {
      return (data.orders ?? []).filter((o) => ids === undefined || ids.includes(o.id));
    },
    async loadKgPerBag() {
      return data.kgPerBag ?? 40;
    },
    async loadLoadRows() {
      return data.loads ?? [];
    },
    async loadBalanceRows() {
      return data.balances ?? [];
    },
    async loadClientRows() {
      return data.clients ?? [];
    },
    async loadDayByDate(date) {
      return days.find((d) => d.date === date) ?? null;
    },
    async loadDaysBetween(from, to) {
      return days.filter((d) => d.date >= from && d.date <= to).sort((a, b) => a.date.localeCompare(b.date));
    },
    async loadTurnRowsByDay(ids) {
      return new Map(ids.map((id) => [id, turns[id] ?? []]));
    },
    async findTurnDayId(turnId) {
      const found = Object.entries(turns).find(([, list]) => list.some((t) => t.id === turnId));
      return found ? Number(found[0]) : null;
    },
    async loadAssignableVehicles() {
      return data.vehicles ?? [];
    },
    async loadClientsLastArrival() {
      return data.arrivals ?? [];
    },
    async loadLedgerFigures(userId) {
      const { initialBalance, ledgers } = figuresOf(userId);
      return { initialBalance, ledgers };
    },
    async loadReviewCounts(userId) {
      return data.pettyCash?.[userId]?.reviewCounts ?? {};
    },
    async loadLedgerSheet(userId, { number }) {
      const { initialBalance, ledgers } = figuresOf(userId);
      const balance = computeLedgerChain(initialBalance, ledgers).find((l) => l.number === number);
      if (!balance) return null;
      return { balance, expenses: data.pettyCash?.[userId]?.expenses?.[balance.id] ?? [], isFirst: false, ledgerKeys: [] };
    },
    async loadExpenseDates() {
      return data.expenseDates ?? new Map();
    },
    async loadPendingEfks() {
      return data.pendingEfks ?? [];
    },
    async loadExpensesWithoutEfk(userId) {
      return data.expensesWithoutEfk?.[userId] ?? [];
    },
    async loadBoxInputs(ownerId) {
      return data.boxes?.[ownerId] ?? [];
    },
    async loadBoxContents(ownerId, id) {
      if (!data.boxes?.[ownerId]?.some((b) => b.id === id)) return null;
      return data.boxContents?.[id] ?? { entries: [], counts: {} };
    },
    async loadBoxAuthors() {
      return data.boxAuthors ?? new Map();
    },
    async loadPlates() {
      return plates;
    },
    async findVehicleIdByPlate(plate) {
      const index = plates.indexOf(plate);
      return index < 0 ? null : index + 1;
    },
    async loadServiceRows(scope, limit) {
      return servicesIn(scope).slice(0, limit);
    },
    async summarizeServices(scope) {
      const rows = servicesIn(scope);
      return { count: rows.length, total: rows.reduce((sum, r) => sum + (r.price ?? 0), 0), withoutPrice: rows.filter((r) => r.price === null).length };
    },
  };
}
