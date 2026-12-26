/** The MCP server of one request: it registers only the tools its user may use. */
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { ForbiddenError } from "@/lib/permissions";
import { LOAD_SUPPLIERS } from "@/modules/loads/domain/load-rules";
import { RECENT_BOXES, type CashMcpQueries } from "./cash-mcp-queries";
import { DEFAULT_EXPIRATION_DAYS, MAX_EXPIRATION_DAYS, VEHICLE_STATUS_FILTERS, type FleetMcpQueries } from "./fleet-mcp-queries";
import { ABSENCE_CATEGORIES, MAX_ABSENCE_DAYS, type HrMcpQueries } from "./hr-mcp-queries";
import type { LogbookMcpQueries } from "./logbook-mcp-queries";
import { allowedTools, DEFAULT_LIMIT, MAX_LIMIT, McpQueryError, type McpUser } from "./mcp-access";
import { MAX_RANGE_DAYS, ORDER_STATUS_FILTERS, type OrdersLoadsMcpQueries } from "./orders-loads-mcp-queries";
import { DEFAULT_SUGGESTIONS, MAX_QUERY_DAYS, type TurnMcpQueries } from "./turn-mcp-queries";

const date = z.string().describe("Fecha AAAA-MM-DD");
const limite = z.number().int().min(1).max(MAX_LIMIT).optional().describe(`Máximo de resultados (por defecto ${DEFAULT_LIMIT})`);
const offset = z.number().int().min(0).optional().describe("Resultados a saltar (usa siguiente_offset)");

const pagina = z.number().int().min(1).optional().describe("Página, desde 1 (usa siguiente_pagina)");

/** Every tool only reads this app's data. */
const annotations = { readOnlyHint: true, openWorldHint: false };

async function answer(read: () => Promise<unknown>) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(await read()) }] };
  } catch (e) {
    // Only the messages written for the user leave the server.
    const known = e instanceof McpQueryError || e instanceof ForbiddenError;
    if (!known) console.error("MCP tool failed", e);
    return { isError: true, content: [{ type: "text" as const, text: known ? (e as Error).message : "No se pudo completar la consulta." }] };
  }
}

export interface McpQueries {
  turns: TurnMcpQueries;
  cash: CashMcpQueries;
  logbook: LogbookMcpQueries;
  commercial: OrdersLoadsMcpQueries;
  hr: HrMcpQueries;
  fleet: FleetMcpQueries;
}

export function createMcpServer(user: McpUser, { turns, cash, logbook, commercial, hr, fleet }: McpQueries): McpServer {
  // The capability is declared up front so that a user without tools gets an empty list, not an error.
  const server = new McpServer({ name: "transportes", version: "1.0.0" }, { capabilities: { tools: {} } });
  const allowed = new Set(allowedTools(user));

  if (allowed.has("turnos_por_fecha")) {
    server.registerTool(
      "turnos_por_fecha",
      {
        description: `Solicitudes de carro (enturnamientos) por día, con estado, vehículo, horas y paradas. Rango máximo de ${MAX_QUERY_DAYS} días.`,
        inputSchema: z.object({ desde: date, hasta: date.optional(), lugar: z.string().max(100).optional().describe("Ciudad o parte de la dirección"), limite, offset }),
        annotations,
      },
      (input) => answer(() => turns.turnsByDate(user, input)),
    );
  }
  if (allowed.has("solicitudes_pendientes")) {
    server.registerTool(
      "solicitudes_pendientes",
      {
        description: "Solicitudes pendientes (sin vehículo) de una fecha; por defecto hoy.",
        inputSchema: z.object({ fecha: date.optional(), limite, offset }),
        annotations,
      },
      (input) => answer(() => turns.pendingRequests(user, input)),
    );
  }
  if (allowed.has("alertas_clientes")) {
    server.registerTool(
      "alertas_clientes",
      { description: "Clientes sin llegadas recientes, del más atrasado al menos.", inputSchema: z.object({ limite, offset }), annotations },
      (input) => answer(() => turns.clientAlerts(user, input)),
    );
  }
  if (allowed.has("sugerir_vehiculo")) {
    server.registerTool(
      "sugerir_vehiculo",
      {
        description: "Vehículos sugeridos para una solicitud pendiente o asignada, los que mejor se ajustan primero.",
        inputSchema: z.object({
          solicitud_id: z.number().int().positive().describe("Id de la solicitud"),
          limite: z.number().int().min(1).max(MAX_LIMIT).optional().describe(`Máximo de vehículos (por defecto ${DEFAULT_SUGGESTIONS})`),
        }),
        annotations,
      },
      (input) => answer(() => turns.suggestVehicles(user, input)),
    );
  }
  if (allowed.has("resumen_caja_menor")) {
    server.registerTool(
      "resumen_caja_menor",
      { description: "Saldo actual, gasto de la última planilla y gastos por revisar de tu caja menor.", inputSchema: z.object({}), annotations },
      () => answer(() => cash.pettyCashSummary(user)),
    );
  }
  if (allowed.has("gastos_caja_menor")) {
    server.registerTool(
      "gastos_caja_menor",
      {
        description: `Gastos de una planilla de tu caja menor (por defecto la última), ${DEFAULT_LIMIT} por página.`,
        inputSchema: z.object({
          numero_libro: z.number().int().positive().optional().describe("Número de la planilla"),
          pagina: z.number().int().min(1).optional().describe("Página, desde 1 (usa siguiente_pagina)"),
        }),
        annotations,
      },
      (input) => answer(() => cash.pettyCashExpenses(user, input)),
    );
  }
  if (allowed.has("efk_pendientes")) {
    server.registerTool(
      "efk_pendientes",
      {
        description: "EFK recientes de SysCafé sin gasto (de toda la empresa) y tus gastos recientes de caja menor sin EFK.",
        inputSchema: z.object({ limite, offset }),
        annotations,
      },
      (input) => answer(() => cash.pendingEfks(user, input)),
    );
  }
  if (allowed.has("caja_diaria")) {
    server.registerTool(
      "caja_diaria",
      {
        description: `Caja diaria por fecha o id, con movimientos, arqueo y saldos. Sin fecha ni id lista las cajas recientes (${RECENT_BOXES} por defecto).`,
        inputSchema: z.object({ fecha: date.optional(), caja_id: z.number().int().positive().optional().describe("Id de la caja"), limite, offset }),
        annotations,
      },
      (input) => answer(() => cash.dailyCash(user, input)),
    );
  }
  if (allowed.has("bitacora_vehiculo")) {
    server.registerTool(
      "bitacora_vehiculo",
      {
        description: "Mantenimientos preventivos y correctivos de un vehículo, del más reciente al más antiguo.",
        inputSchema: z.object({
          placa: z.string().min(1).max(20).describe("Placa del vehículo"),
          buscar: z.string().max(100).optional().describe("Texto en la descripción, proveedor, notas o tipo"),
          limite,
        }),
        annotations,
      },
      (input) => answer(() => logbook.vehicleServices(user, input)),
    );
  }
  if (allowed.has("resumen_bitacora")) {
    server.registerTool(
      "resumen_bitacora",
      {
        description: "Totales de mantenimiento preventivo y correctivo, de toda la flota o de un vehículo, opcionalmente entre dos fechas.",
        inputSchema: z.object({ desde: date.optional(), hasta: date.optional(), placa: z.string().min(1).max(20).optional().describe("Placa del vehículo") }),
        annotations,
      },
      (input) => answer(() => logbook.logbookSummary(user, input)),
    );
  }
  if (allowed.has("pedidos_por_fecha")) {
    server.registerTool(
      "pedidos_por_fecha",
      {
        description: `Pedidos por fecha de entrega, con franja, cliente, finca, productos (bultos y toneladas) y estado. Los anulados solo salen si se piden. Rango máximo de ${MAX_RANGE_DAYS} días.`,
        inputSchema: z.object({
          desde: date,
          hasta: date.optional(),
          estado: z.string().max(30).optional().describe(ORDER_STATUS_FILTERS.join(", ")),
          cliente: z.string().max(100).optional().describe("Nombre o parte del nombre del cliente"),
          pagina,
        }),
        annotations,
      },
      (input) => answer(() => commercial.ordersByDate(user, input)),
    );
  }
  if (allowed.has("pedidos_por_cargar")) {
    server.registerTool(
      "pedidos_por_cargar",
      {
        description: "Pedidos con bultos todavía por cargar, por proveedor y producto, de la entrega más antigua a la más reciente.",
        inputSchema: z.object({ limite, offset }),
        annotations,
      },
      (input) => answer(() => commercial.ordersToLoad(user, input)),
    );
  }
  if (allowed.has("cargues_por_fecha")) {
    server.registerTool(
      "cargues_por_fecha",
      {
        description: `Cargues por fecha, con proveedor, placa, productos (toneladas, costo, SIESA, pedido proveedor y pedido asociado) y totales. Rango máximo de ${MAX_RANGE_DAYS} días.`,
        inputSchema: z.object({ desde: date, hasta: date.optional(), proveedor: z.enum(LOAD_SUPPLIERS).optional(), pagina }),
        annotations,
      },
      (input) => answer(() => commercial.loadsByDate(user, input)),
    );
  }
  if (allowed.has("saldos_transporte")) {
    server.registerTool(
      "saldos_transporte",
      {
        description: "Saldos de transporte pendientes (bultos que no cupieron en el camión), con su fecha programada y viajes hechos.",
        inputSchema: z.object({ limite, offset }),
        annotations,
      },
      (input) => answer(() => commercial.transportBalances(user, input)),
    );
  }
  if (allowed.has("buscar_cliente")) {
    server.registerTool(
      "buscar_cliente",
      {
        description: "Busca clientes por nombre y devuelve sus datos y fincas de entrega.",
        inputSchema: z.object({ nombre: z.string().min(1).max(100).describe("Nombre o parte del nombre"), limite }),
        annotations,
      },
      (input) => answer(() => commercial.findClients(user, input)),
    );
  }
  const employeeId = z.string().max(36).describe("Id del empleado (usa empleados)");
  if (allowed.has("empleados")) {
    server.registerTool(
      "empleados",
      {
        description: "Empleados con cargo, empresa, estado, fechas de ingreso y retiro y contrato. Sin datos personales.",
        inputSchema: z.object({
          buscar: z.string().max(100).optional().describe("Nombre o parte del nombre"),
          empresa: z.string().max(100).optional().describe("Nombre o parte del nombre de la empresa"),
          estado: z.string().max(20).optional().describe("activo o retirado; sin él salen todos"),
          pagina,
        }),
        annotations,
      },
      (input) => answer(() => hr.employees(user, input)),
    );
  }
  if (allowed.has("empleado")) {
    server.registerTool(
      "empleado",
      { description: "Un empleado, su saldo de vacaciones y cuántas novedades tiene este año.", inputSchema: z.object({ id: employeeId }), annotations },
      (input) => answer(() => hr.employee(user, input)),
    );
  }
  if (allowed.has("vacaciones_empleado")) {
    server.registerTool(
      "vacaciones_empleado",
      { description: "Días de vacaciones causados, tomados y disponibles de un empleado, con los periodos disfrutados.", inputSchema: z.object({ id: employeeId }), annotations },
      (input) => answer(() => hr.employeeVacations(user, input)),
    );
  }
  if (allowed.has("novedades_rrhh")) {
    server.registerTool(
      "novedades_rrhh",
      {
        description: `Ausencias (incapacidad, permiso, licencia, vacaciones) que tocan un rango de fechas, con empleado, fechas y días. Rango máximo de ${MAX_ABSENCE_DAYS} días.`,
        inputSchema: z.object({ desde: date, hasta: date.optional(), tipo: z.enum(ABSENCE_CATEGORIES).optional(), pagina }),
        annotations,
      },
      (input) => answer(() => hr.absences(user, input)),
    );
  }
  if (allowed.has("retiros")) {
    server.registerTool(
      "retiros",
      {
        description: "Retiros de empleados (empleado, fecha y tipo), del más reciente al más antiguo.",
        inputSchema: z.object({ desde: date.optional(), hasta: date.optional(), pagina }),
        annotations,
      },
      (input) => answer(() => hr.terminations(user, input)),
    );
  }
  if (allowed.has("resumen_rrhh")) {
    server.registerTool(
      "resumen_rrhh",
      { description: "Número de empleados activos y retirados, en total y por empresa.", inputSchema: z.object({}), annotations },
      () => answer(() => hr.summary(user)),
    );
  }
  if (allowed.has("documentos_rrhh")) {
    server.registerTool(
      "documentos_rrhh",
      {
        description: "Documentos de RRHH generados o enviados a firma: tipo, empleado, fecha y si fueron editados o firmados. Sin su contenido.",
        inputSchema: z.object({ buscar: z.string().max(100).optional().describe("Nombre del empleado o tipo de documento"), pagina }),
        annotations,
      },
      (input) => answer(() => hr.documents(user, input)),
    );
  }
  const plate = z.string().min(1).max(20).describe("Placa del vehículo");
  const search = (what: string) => z.string().max(100).optional().describe(what);
  if (allowed.has("vehiculos")) {
    server.registerTool(
      "vehiculos",
      {
        description: "Vehículos de la flota con clase, estado, capacidad, remolque y vencimientos de SOAT, tecnomecánica y póliza.",
        inputSchema: z.object({
          buscar: search("Placa o clase, o parte de ellas"),
          estado: z.enum(VEHICLE_STATUS_FILTERS).optional(),
          clase: search("Nombre o parte de la clase"),
          pagina,
        }),
        annotations,
      },
      (input) => answer(() => fleet.vehicles(user, input)),
    );
  }
  if (allowed.has("vehiculo")) {
    server.registerTool(
      "vehiculo",
      {
        description: "Un vehículo: estado, clase, capacidad, kilometraje, documentos, impuesto, remolque y conductor asignado.",
        inputSchema: z.object({ placa: plate }),
        annotations,
      },
      (input) => answer(() => fleet.vehicle(user, input)),
    );
  }
  if (allowed.has("vencimientos_flota")) {
    server.registerTool(
      "vencimientos_flota",
      {
        description: "Documentos, impuestos y cambios de aceite vencidos o por vencer, lo más urgente primero. Sin vehículos quietos, en taller ni vendidos.",
        inputSchema: z.object({
          dias: z.number().int().min(0).max(MAX_EXPIRATION_DAYS).optional().describe(`Días hacia adelante (por defecto ${DEFAULT_EXPIRATION_DAYS})`),
        }),
        annotations,
      },
      (input) => answer(() => fleet.expirations(user, input)),
    );
  }
  if (allowed.has("preoperacionales")) {
    server.registerTool(
      "preoperacionales",
      {
        description: "Inspecciones preoperacionales, de la más reciente a la más antigua: conductor, puntos en mal estado, decisión de salida y cierre.",
        inputSchema: z.object({ placa: plate.optional(), fecha: date.optional(), buscar: search("Conductor, punto en mal estado u observación"), limite }),
        annotations,
      },
      (input) => answer(() => fleet.inspections(user, input)),
    );
  }
  if (allowed.has("partes_diarios")) {
    server.registerTool(
      "partes_diarios",
      {
        description: "Partes diarios de una fecha (por defecto hoy), o los últimos de una placa si no se da fecha.",
        inputSchema: z.object({ fecha: date.optional(), placa: plate.optional(), buscar: search("Conductor, novedad, ruta o ubicación") }),
        annotations,
      },
      (input) => answer(() => fleet.dailyReports(user, input)),
    );
  }
  if (allowed.has("conductores")) {
    server.registerTool(
      "conductores",
      {
        description: "Conductores con su estado y los vehículos que tienen asignados. Sin datos personales.",
        inputSchema: z.object({ buscar: search("Nombre o placa") }),
        annotations,
      },
      (input) => answer(() => fleet.drivers(user, input)),
    );
  }
  return server;
}
