/** In-memory repository and builders for the MCP tests. */
import type { ClientLastArrival } from "@/modules/turns/domain/client-alerts";
import type { TurnDayRow, TurnRow } from "@/modules/turns/domain/turn-board";
import type { StopRow } from "@/modules/turns/domain/turn-stops";
import type { BoxInput } from "@/modules/daily-cash/domain/box-balances";
import type { EntryRow } from "@/modules/daily-cash/domain/daily-cash-rows";
import type { ServiceRow } from "@/modules/logbook/domain/logbook";
import { computeLedgerChain } from "@/modules/petty-cash/domain/ledger-balances";
import type { ExpenseRow, ExpenseWithoutEfkRow, LedgerFigures, PendingEfkRow } from "@/modules/petty-cash/domain/petty-cash-rows";
import type { CashMcpRepository } from "./cash-mcp-queries";
import type { LogbookMcpRepository, LogbookMcpScope } from "./logbook-mcp-queries";
import type { McpUser } from "./mcp-access";
import type { McpRepository } from "./turn-mcp-queries";

export const mcpUser = (
  flags: { admin?: boolean; enturn?: boolean; role?: McpUser["role"]; userId?: string; pettyCash?: boolean; dailyCash?: boolean; memberOf?: string } = {},
): McpUser => ({
  role: flags.role ?? "staff",
  actor: { userId: flags.userId ?? "u1", canAdmin: flags.admin ?? false, canEnturn: flags.enturn ?? false, requiresClientLocation: false, requiresCompanyPoint: false },
  hasPettyCash: flags.pettyCash ?? false,
  hasDailyCash: flags.dailyCash ?? false,
  dailyCashMemberOf: flags.memberOf ?? null,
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

export function fakeRepository(data: {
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
} = {}): McpRepository & CashMcpRepository & LogbookMcpRepository {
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
