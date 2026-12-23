/** In-memory repository and builders for the MCP tests. */
import type { ClientLastArrival } from "@/modules/turns/domain/client-alerts";
import type { TurnDayRow, TurnRow } from "@/modules/turns/domain/turn-board";
import type { StopRow } from "@/modules/turns/domain/turn-stops";
import type { McpRepository, McpUser } from "./turn-mcp-queries";

export const mcpUser = (flags: { admin?: boolean; enturn?: boolean; role?: McpUser["role"] } = {}): McpUser => ({
  role: flags.role ?? "staff",
  actor: { userId: "u1", canAdmin: flags.admin ?? false, canEnturn: flags.enturn ?? false, requiresClientLocation: false, requiresCompanyPoint: false },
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
} = {}): McpRepository {
  const days = data.days ?? [];
  const turns = data.turns ?? {};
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
  };
}
