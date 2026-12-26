/**
 * The permission model of the MCP server and what every module of queries and writes shares. Listing a
 * tool and running it both go through `RULES`, so neither trusts what was listed.
 */
import { canSeeClientAlerts, canUseCoteroPayments, canUseDailyCash, canUseHumanResources, canUsePettyCash, canViewSection, dailyCashAccess, ForbiddenError, type Role } from "@/lib/permissions";
import type { IsoDate } from "@/modules/shared/domain/dates";
import type { TurnActor } from "@/modules/turns/domain/turn-rules";

export interface McpUser {
  actor: TurnActor;
  role: Role;
  hasPettyCash: boolean;
  hasDailyCash: boolean;
  hasHumanResources: boolean;
  hasCoteroPayments: boolean;
  /** The owner of the daily-cash chain the user is a member of; null when she is a member of none. */
  dailyCashMemberOf: string | null;
  /** The token carries `turns:write`: it comes from the token, never from the stored user. */
  canWriteTurns: boolean;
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
  "empleados",
  "empleado",
  "vacaciones_empleado",
  "novedades_rrhh",
  "retiros",
  "resumen_rrhh",
  "documentos_rrhh",
  "vehiculos",
  "vehiculo",
  "vencimientos_flota",
  "preoperacionales",
  "partes_diarios",
  "conductores",
  "resumen_hoy",
  "pagos_coteros",
  "saldo_coteros",
  "mantenimiento_vehiculo",
  "mantenimientos_pendientes",
  "asignar_vehiculo",
  "marcar_salida",
  "marcar_llegada",
  "deshacer_salida",
  "deshacer_llegada",
  "marcar_no_cumplido",
  "cancelar_solicitud",
  "cancelar_parada",
  "cambiar_fecha",
  "ventana_recepcion",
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
const usesFleet = (user: McpUser) => canViewSection(user.role, "fleet");
const usesInspections = (user: McpUser) => canViewSection(user.role, "inspections");
/** A flag, not a role: not even an admin has it implicitly. */
const usesHumanResources = (user: McpUser) => canUseHumanResources(user.hasHumanResources);

const usesCoteros = (user: McpUser) => canUseCoteroPayments(user.hasCoteroPayments);
/** The day's summary has something to say to whoever sees at least one of its parts. */
const usesToday = (user: McpUser) => [usesTurns, usesLoads, usesOrders, usesFleet, usesPettyCash, usesDailyCash].some((uses) => uses(user));

/** Changes need the write scope on top of the permission. */
const administersTurns = (user: McpUser) => user.canWriteTurns && user.actor.canAdmin;
/** An enturnadora may cancel too: the command decides whether the request is hers and still open. */
const cancelsTurns = (user: McpUser) => user.canWriteTurns && usesTurns(user);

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
  empleados: usesHumanResources,
  empleado: usesHumanResources,
  vacaciones_empleado: usesHumanResources,
  novedades_rrhh: usesHumanResources,
  retiros: usesHumanResources,
  resumen_rrhh: usesHumanResources,
  documentos_rrhh: usesHumanResources,
  vehiculos: usesFleet,
  vehiculo: usesFleet,
  vencimientos_flota: usesFleet,
  preoperacionales: usesInspections,
  partes_diarios: usesInspections,
  conductores: (user) => canViewSection(user.role, "drivers"),
  resumen_hoy: usesToday,
  pagos_coteros: usesCoteros,
  saldo_coteros: usesCoteros,
  mantenimiento_vehiculo: usesFleet,
  mantenimientos_pendientes: usesFleet,
  asignar_vehiculo: administersTurns,
  marcar_salida: administersTurns,
  marcar_llegada: administersTurns,
  deshacer_salida: administersTurns,
  deshacer_llegada: administersTurns,
  marcar_no_cumplido: administersTurns,
  cancelar_solicitud: cancelsTurns,
  cancelar_parada: cancelsTurns,
  cambiar_fecha: administersTurns,
  ventana_recepcion: administersTurns,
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

/** One page of `DEFAULT_LIMIT` items, counted from 1. */
export function pageOf<T>(items: readonly T[], requested: number | undefined) {
  const pagina = Math.max(1, requested ?? 1);
  const { page, total, siguiente_offset } = paginate(items, { offset: (pagina - 1) * DEFAULT_LIMIT });
  return { page, paging: { pagina, total, siguiente_pagina: siguiente_offset === null ? null : pagina + 1 } };
}
