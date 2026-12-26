/**
 * The permission model of the MCP server and what every module of read-only queries shares. Listing a
 * tool and running its query both go through `RULES`, so a query never trusts what was listed.
 */
import { canSeeClientAlerts, canUseDailyCash, canUsePettyCash, canViewSection, dailyCashAccess, ForbiddenError, type Role } from "@/lib/permissions";
import type { IsoDate } from "@/modules/shared/domain/dates";
import type { TurnActor } from "@/modules/turns/domain/turn-rules";

export interface McpUser {
  actor: TurnActor;
  role: Role;
  hasPettyCash: boolean;
  hasDailyCash: boolean;
  /** The owner of the daily-cash chain the user is a member of; null when she is a member of none. */
  dailyCashMemberOf: string | null;
}

export const TOOL_NAMES = [
  "turnos_por_fecha",
  "solicitudes_pendientes",
  "alertas_clientes",
  "sugerir_vehiculo",
  "resumen_caja_menor",
  "gastos_caja_menor",
  "efk_pendientes",
  "caja_diaria",
  "bitacora_vehiculo",
  "resumen_bitacora",
  "pedidos_por_fecha",
  "pedidos_por_cargar",
  "cargues_por_fecha",
  "saldos_transporte",
  "buscar_cliente",
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

/** A message meant for the user: a bad argument or a request that cannot be answered. */
export class McpQueryError extends Error {}

/** Whose daily-cash chain the user reads; always derived from the loaded user, never from a tool argument. */
export const dailyCashOf = (user: McpUser) =>
  dailyCashAccess({ id: user.actor.userId, hasDailyCash: user.hasDailyCash, dailyCashMemberOf: user.dailyCashMemberOf });

const usesTurns = (user: McpUser) => user.actor.canAdmin || user.actor.canEnturn;
const usesPettyCash = (user: McpUser) => canUsePettyCash(user.hasPettyCash);
const usesDailyCash = (user: McpUser) => canUseDailyCash(user.hasDailyCash) || dailyCashOf(user) !== null;
const usesLogbook = (user: McpUser) => canViewSection(user.role, "logbook");
const usesOrders = (user: McpUser) => canViewSection(user.role, "orders");
const usesLoads = (user: McpUser) => canViewSection(user.role, "loads");
const usesClients = (user: McpUser) => canViewSection(user.role, "clients");

/** Without a turn flag there are no turn tools: the alerts live inside the enturnamientos too. */
const RULES: Record<ToolName, (user: McpUser) => boolean> = {
  turnos_por_fecha: usesTurns,
  solicitudes_pendientes: usesTurns,
  alertas_clientes: (user) => usesTurns(user) && canSeeClientAlerts(user.role),
  sugerir_vehiculo: (user) => user.actor.canAdmin,
  resumen_caja_menor: usesPettyCash,
  gastos_caja_menor: usesPettyCash,
  efk_pendientes: usesPettyCash,
  caja_diaria: usesDailyCash,
  bitacora_vehiculo: usesLogbook,
  resumen_bitacora: usesLogbook,
  pedidos_por_fecha: usesOrders,
  pedidos_por_cargar: usesOrders,
  cargues_por_fecha: usesLoads,
  saldos_transporte: usesLoads,
  buscar_cliente: usesClients,
};

export function allowedTools(user: McpUser): ToolName[] {
  return TOOL_NAMES.filter((name) => RULES[name](user));
}

export function assertAllowed(user: McpUser, tool: ToolName): void {
  if (!RULES[tool](user)) throw new ForbiddenError();
}

export function assertDate(value: string): IsoDate {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : Number.NaN;
  // Round-trip so "2026-02-31" is not silently read as March.
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new McpQueryError(`Fecha inválida: "${value}". Usa el formato AAAA-MM-DD.`);
  }
  return value;
}

export const clampLimit = (limit: number | undefined, fallback = DEFAULT_LIMIT) => Math.min(MAX_LIMIT, Math.max(1, limit ?? fallback));

export function paginate<T>(items: readonly T[], input: { limite?: number; offset?: number }) {
  const offset = Math.max(0, input.offset ?? 0);
  const page = items.slice(offset, offset + clampLimit(input.limite));
  const next = offset + page.length;
  return { page, total: items.length, offset, siguiente_offset: next < items.length ? next : null };
}
