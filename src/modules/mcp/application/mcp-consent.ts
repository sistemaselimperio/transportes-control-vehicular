/** What the consent page tells a user an app may do: derived from the same rules that list the tools, so it never names an area she cannot use. */
import { allowedTools, type McpUser, type ToolName } from "./mcp-access";

type Entry = { kind: "read" | "write"; label: string };

const ENTRIES: Record<ToolName, Entry> = {
  turnos_por_fecha: { kind: "read", label: "enturnamientos" },
  solicitudes_pendientes: { kind: "read", label: "enturnamientos" },
  alertas_clientes: { kind: "read", label: "alertas de clientes" },
  sugerir_vehiculo: { kind: "read", label: "enturnamientos" },
  resumen_caja_menor: { kind: "read", label: "caja menor" },
  gastos_caja_menor: { kind: "read", label: "caja menor" },
  efk_pendientes: { kind: "read", label: "caja menor" },
  caja_diaria: { kind: "read", label: "caja diaria" },
  bitacora_vehiculo: { kind: "read", label: "bitácora" },
  resumen_bitacora: { kind: "read", label: "bitácora" },
  pedidos_por_fecha: { kind: "read", label: "pedidos" },
  pedidos_por_cargar: { kind: "read", label: "pedidos" },
  cargues_por_fecha: { kind: "read", label: "cargues" },
  saldos_transporte: { kind: "read", label: "cargues" },
  buscar_cliente: { kind: "read", label: "clientes" },
  empleados: { kind: "read", label: "recursos humanos (datos básicos)" },
  empleado: { kind: "read", label: "recursos humanos (datos básicos)" },
  vacaciones_empleado: { kind: "read", label: "recursos humanos (datos básicos)" },
  novedades_rrhh: { kind: "read", label: "recursos humanos (datos básicos)" },
  retiros: { kind: "read", label: "recursos humanos (datos básicos)" },
  resumen_rrhh: { kind: "read", label: "recursos humanos (datos básicos)" },
  documentos_rrhh: { kind: "read", label: "recursos humanos (datos básicos)" },
  vehiculos: { kind: "read", label: "flota" },
  vehiculo: { kind: "read", label: "flota" },
  vencimientos_flota: { kind: "read", label: "flota" },
  preoperacionales: { kind: "read", label: "preoperacionales" },
  partes_diarios: { kind: "read", label: "preoperacionales" },
  conductores: { kind: "read", label: "conductores" },
  resumen_hoy: { kind: "read", label: "resumen del día" },
  pagos_coteros: { kind: "read", label: "pagos a coteros" },
  saldo_coteros: { kind: "read", label: "pagos a coteros" },
  mantenimiento_vehiculo: { kind: "read", label: "mantenimiento" },
  mantenimientos_pendientes: { kind: "read", label: "mantenimiento" },
  asignar_vehiculo: { kind: "write", label: "asignar o quitar vehículos" },
  marcar_salida: { kind: "write", label: "marcar salidas y llegadas" },
  marcar_llegada: { kind: "write", label: "marcar salidas y llegadas" },
  deshacer_salida: { kind: "write", label: "marcar salidas y llegadas" },
  deshacer_llegada: { kind: "write", label: "marcar salidas y llegadas" },
  marcar_no_cumplido: { kind: "write", label: "marcar no cumplidos" },
  cancelar_solicitud: { kind: "write", label: "cancelar solicitudes o paradas" },
  cancelar_parada: { kind: "write", label: "cancelar solicitudes o paradas" },
  cambiar_fecha: { kind: "write", label: "cambiar fechas" },
  ventana_recepcion: { kind: "write", label: "abrir o cerrar la recepción de pedidos" },
};

export function consentSummary(user: McpUser): { reads: string[]; writes: string[] } {
  const reads = new Set<string>();
  const writes = new Set<string>();
  for (const tool of allowedTools(user)) {
    const { kind, label } = ENTRIES[tool];
    (kind === "read" ? reads : writes).add(label);
  }
  return { reads: [...reads], writes: [...writes] };
}

/** "a, b y c". */
export function joinSpanish(items: readonly string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
}
