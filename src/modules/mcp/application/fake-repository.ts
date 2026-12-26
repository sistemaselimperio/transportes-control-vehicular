/** In-memory repository and builders for the MCP tests. */
import type { ClientRow } from "@/modules/clients/domain/client-row";
import type { LoadBalanceRow } from "@/modules/loads/domain/load-balance";
import type { LoadLineRow } from "@/modules/loads/domain/load-lines";
import type { LoadRow } from "@/modules/loads/domain/load-rules";
import type { OrderLineRow, OrderRow } from "@/modules/orders/domain/order-rules";
import type { ClientLastArrival } from "@/modules/turns/domain/client-alerts";
import type { TurnDayRecord, TurnPorts, TurnRecord, TurnStopRecord } from "@/modules/turns/application/turn-commands";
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
import type { CoteroMcpRepository, CoteroReceiptMcpRow } from "./cotero-mcp-queries";
import type { MaintenanceMcpRepository } from "./maintenance-mcp-queries";
import type { FuelRow, OilRow, TireRow } from "@/modules/logbook/domain/logbook";
import type { TireEventRow } from "@/modules/trailer-tires/domain/tire-events";

export const mcpUser = (
  flags: { admin?: boolean; enturn?: boolean; role?: McpUser["role"]; userId?: string; pettyCash?: boolean; dailyCash?: boolean; memberOf?: string; humanResources?: boolean; coteros?: boolean; write?: boolean } = {},
): McpUser => ({
  // A role with no section of its own, so that a test only gets what it asks for.
  role: flags.role ?? "hr",
  actor: { userId: flags.userId ?? "u1", canAdmin: flags.admin ?? false, canEnturn: flags.enturn ?? false, requiresClientLocation: false, requiresCompanyPoint: false },
  hasPettyCash: flags.pettyCash ?? false,
  hasDailyCash: flags.dailyCash ?? false,
  dailyCashMemberOf: flags.memberOf ?? null,
  hasHumanResources: flags.humanResources ?? false,
  hasCoteroPayments: flags.coteros ?? false,
  canWriteTurns: flags.write ?? false,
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

export const coteroReceipt = (id: number, over: Partial<CoteroReceiptMcpRow> = {}): CoteroReceiptMcpRow => ({
  id,
  receiptNumber: `T${id}`,
  date: "2026-12-26",
  coteroKey: "doc:1098765432",
  coteroName: "Juan Cotero",
  vehiclePlate: "TRN084",
  trailerPlate: null,
  privateVehicle: false,
  payUnit: "ton",
  tons: 10,
  bags: null,
  tariffPerTon: 8000,
  tariffPerBag: null,
  amount: 80000,
  status: "pending",
  settlementNumber: null,
  ...over,
});

export function fakeRepository(data: {
  coteroReceipts?: CoteroReceiptMcpRow[];
  /** Maintenance history by vehicle id, newest first. */
  oil?: Record<number, OilRow[]>;
  tireChanges?: Record<number, TireRow[]>;
  fuel?: Record<number, FuelRow[]>;
  tireEvents?: Record<number, TireEventRow[]>;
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
} = {}): McpRepository & CashMcpRepository & LogbookMcpRepository & OrdersLoadsMcpRepository & HrMcpRepository & FleetMcpRepository & CoteroMcpRepository & MaintenanceMcpRepository {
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
    async loadCoteroReceipts() {
      return data.coteroReceipts ?? [];
    },
    async loadOilChanges(vehicleId, limit) {
      return (data.oil?.[vehicleId] ?? []).slice(0, limit);
    },
    async loadTireChanges(vehicleId, limit) {
      return (data.tireChanges?.[vehicleId] ?? []).slice(0, limit);
    },
    async loadFuelFills(vehicleId, limit) {
      return (data.fuel?.[vehicleId] ?? []).slice(0, limit);
    },
    async loadTrailerTireEvents(vehicleId) {
      return data.tireEvents?.[vehicleId] ?? [];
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

export const turnStopRecord = (id: number, over: Partial<TurnStopRecord> = {}): TurnStopRecord => ({
  id,
  position: 1,
  status: "activa",
  remissionNumber: null,
  destination: "Finca",
  mapsUrl: null,
  weightTons: 4.2,
  filePath: null,
  clientLocationId: null,
  companyPointId: null,
  cancelledAt: null,
  cancelledBy: null,
  ...over,
});

/** A stored request of user "e1" on jornada 1, with one stop (id `id * 10 + 1`) unless `stops` is given. */
export const turnRecord = (id: number, over: Partial<TurnRecord> = {}): TurnRecord => ({
  id,
  turnDayId: 1,
  status: "pendiente",
  vehicleId: null,
  product: null,
  remissionNumber: null,
  destination: "Finca",
  weightTons: 4.2,
  stops: [turnStopRecord(id * 10 + 1)],
  neededAt: null,
  estimatedDurationMinutes: null,
  departedAt: null,
  arrivedAt: null,
  notFulfilledReason: null,
  notes: null,
  createdBy: "e1",
  createdByName: "Rocío",
  creatorRequiresClientLocation: false,
  creatorRequiresCompanyPoint: false,
  ...over,
});

export interface FakeTurnSeed {
  turns?: TurnRecord[];
}

/** Friday 2026-11-27 with its windows open at 10:00 Bogotá, and Saturday's, whose early window runs that Friday. */
const storedDays = (): TurnDayRecord[] => [
  {
    id: 1,
    date: "2026-11-27",
    opensAt: new Date("2026-11-27T12:00:00Z"),
    closesAt: new Date("2026-11-27T22:00:00Z"),
    dayWindowEnabled: true,
    earlyOpensAt: new Date("2026-11-26T12:00:00Z"),
    earlyClosesAt: new Date("2026-11-26T22:00:00Z"),
  },
  {
    id: 2,
    date: "2026-11-28",
    opensAt: new Date("2026-11-28T11:00:00Z"),
    closesAt: new Date("2026-11-28T23:00:00Z"),
    dayWindowEnabled: true,
    earlyOpensAt: new Date("2026-11-27T12:00:00Z"),
    earlyClosesAt: new Date("2026-11-27T22:00:00Z"),
  },
];

/** One in-memory store seen both ways: the ports the commands write through and the repository the reads use. */
export function fakeTurnStore(seed: FakeTurnSeed = {}) {
  const days = storedDays();
  const turns = structuredClone(seed.turns ?? []);
  const vehicles = [
    { id: 5, plate: "TRN-005", status: "ACTIVE", capacity: 20 },
    { id: 7, plate: "TRN-007", status: "ACTIVE", capacity: 3 },
  ];
  const calls = {
    transitions: [] as Array<{ id: number; patch: Parameters<TurnPorts["saveTransition"]>[2] }>,
    edits: [] as Array<{ id: number; edit: Parameters<TurnPorts["saveEdit"]>[2] }>,
    savedDays: [] as Array<{ rows: Parameters<TurnPorts["saveDays"]>[0] }>,
  };
  const live = () => turns.filter((t) => t.status !== "cancelado");
  const addDay = (date: string, windows: Omit<TurnDayRecord, "id" | "date">) => {
    const record = { ...windows, id: days.length + 1, date };
    days.push(record);
    return record;
  };
  const rowOf = (t: TurnRecord): TurnRow => {
    const active = t.stops.filter((s) => s.status === "activa");
    return turn(t.id, {
      status: t.status,
      vehicleId: t.vehicleId,
      plate: vehicles.find((v) => v.id === t.vehicleId)?.plate ?? null,
      destination: t.destination,
      weightTons: t.weightTons,
      neededAt: t.neededAt,
      departedAt: t.departedAt,
      arrivedAt: t.arrivedAt,
      createdByName: t.createdByName,
      stops: active.map((s) => stop({ id: s.id, position: s.position, remissionNumber: s.remissionNumber, destination: s.destination ?? "Finca", weightTons: s.weightTons })),
    });
  };

  const ports: TurnPorts = {
    findDayByDate: async (date) => days.find((d) => d.date === date) ?? null,
    findDay: async (id) => days.find((d) => d.id === id) ?? null,
    findLatestDay: async () => [...days].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
    insertDayIfAbsent: async (input) => (days.some((d) => d.date === input.date) ? null : addDay(input.date, input)),
    saveDays: async (rows) => {
      calls.savedDays.push({ rows });
      for (const row of rows) {
        const current = days.find((d) => d.date === row.date);
        if (current) Object.assign(current, row.windows);
        else addDay(row.date, row.windows);
      }
    },
    findVehicle: async (id) => vehicles.find((v) => v.id === id) ?? null,
    findLocations: async (ids) => ids.map((id) => ({ id, name: `Finca ${id}`, hasMapsUrl: true })),
    findExistingPointIds: async (ids) => [...ids],
    ensurePointForPunto: async () => null,
    listActiveTurns: async (dayId) => live().filter((t) => t.turnDayId === dayId),
    findTurn: async (id) => structuredClone(live().find((t) => t.id === id) ?? null),
    findStopFile: async () => null,
    findLiveRemission: async (number) => live().find((t) => t.stops.some((s) => s.status === "activa" && s.remissionNumber === number)) ?? null,
    listFulfilledTrips: async () => [],
    insertTurn: async () => {},
    saveTransition: async (id, _expected, patch) => {
      calls.transitions.push({ id, patch });
      Object.assign(turns.find((t) => t.id === id)!, patch);
      return true;
    },
    saveEdit: async (id, _expected, edit) => {
      calls.edits.push({ id, edit });
      const record = turns.find((t) => t.id === id)!;
      Object.assign(record, edit.fields, edit.cancellation);
      record.stops = edit.stops.map((w) => ({ ...w, id: w.id! }));
      return true;
    },
    deleteTurn: async () => {},
  };

  const rows = () => live().map((t) => [t.turnDayId, rowOf(t)] as const);
  const repository: McpRepository = {
    ...fakeRepository(),
    loadDayByDate: async (date) => days.find((d) => d.date === date) ?? null,
    loadDaysBetween: async (from, to) => days.filter((d) => d.date >= from && d.date <= to),
    loadTurnRowsByDay: async (ids) => new Map(ids.map((id) => [id, rows().filter(([dayId]) => dayId === id).map(([, row]) => row)])),
    loadAssignableVehicles: async () => vehicles,
  };

  return { ports, repository, calls, turns, days };
}
