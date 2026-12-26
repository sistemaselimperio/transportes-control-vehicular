/**
 * Read-only queries of the fleet, its pre-operational inspections and its drivers, for the roles that see
 * those sections.
 *
 * The answers go to third-party AI providers, so they are data-minimized: every one is built field by
 * field (never by spreading a row), and drivers and owners are at most a name: never identity numbers,
 * contact data, signatures, files or their paths, sale data, engine, chassis or serial numbers, or
 * health answers. Do not add a field here without the owner's decision. The logbook has its own tools.
 */
import { alertsSilenced, type AlertStatus, type VehicleStatus } from "@/modules/alerts/domain/alert-status";
import { buildAttentionItems, type DashboardRow, type ItemKind } from "@/modules/dashboard/domain/dashboard-metrics";
import { sortDriverRows, type DriverStatus } from "@/modules/drivers/domain/driver-row";
import type { DailyReportRow } from "@/modules/inspections/domain/daily-report";
import type { ExitDecision } from "@/modules/inspections/domain/exit-decision";
import { PREOPERATIONAL_CHECKLIST } from "@/modules/inspections/domain/preoperational-checklist";
import type { InspectionAnswers } from "@/modules/inspections/domain/preoperational-inspection";
import { normalizePlateQuery } from "@/modules/logbook/domain/logbook";
import { daysBetween, todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { matchesQuery } from "@/modules/shared/domain/search-key";
import { parseHistorySearch } from "@/modules/vehicles/domain/history-tab";
import { buildVehicleRow, STATUS_LABELS, type DocCell, type VehicleRowInput } from "@/modules/vehicles/domain/vehicle-row";
import { assertAllowed, assertDate, clampLimit, McpQueryError, pageOf, type McpUser } from "./mcp-access";

export const VEHICLE_STATUS_FILTERS = ["activo", "quieta", "en_taller", "vendido"] as const;
export type VehicleStatusFilter = (typeof VEHICLE_STATUS_FILTERS)[number];

/** Days ahead of the expirations when none are asked, and the most that can be asked. */
export const DEFAULT_EXPIRATION_DAYS = 30;
export const MAX_EXPIRATION_DAYS = 365;

/** The checklist section about the driver's own condition: its answers are health data. */
export const DRIVER_CONDITION_ITEM_IDS: readonly string[] = PREOPERATIONAL_CHECKLIST.filter((s) => s.id === "driver").flatMap((s) =>
  s.items.map((i) => i.id),
);

export interface FleetVehicle extends VehicleRowInput {
  /** Plate of the trailer anchored to this vehicle. */
  trailerPlate: string | null;
  /** Plate of the tractor this trailer is anchored to. */
  towedByPlate: string | null;
}

export interface FleetDriverRow {
  name: string;
  status: DriverStatus;
  /** Plates of the vehicles currently assigned. */
  plates: string[];
}

export interface FleetInspectionRow {
  vehicleId: number | null;
  inspectionDate: IsoDate;
  inspectionTime: string;
  plate: string;
  trailerPlate: string | null;
  driverName: string;
  hasCriticalFailure: boolean;
  answers: InspectionAnswers;
  exitDecision: ExitDecision | null;
  exitAuthorizedTime: string | null;
  closureDate: IsoDate | null;
  closureWorkOrder: string | null;
  closureAction: string | null;
  closureResponsible: string | null;
}

export interface FleetInspectionScope {
  /** As tractor or as trailer. */
  vehicleId?: number;
  date?: IsoDate;
  /** Driver, failed item or note; empty means no search. */
  search: string;
}

export interface FleetMcpRepository {
  /** The whole fleet, sold vehicles included, ordered by plate. */
  loadFleetVehicles(today: IsoDate): Promise<FleetVehicle[]>;
  loadFleetDrivers(): Promise<FleetDriverRow[]>;
  /** Newest first, at most `limit`. */
  loadFleetInspections(scope: FleetInspectionScope, limit: number): Promise<FleetInspectionRow[]>;
  /** The latest daily report of each plate on `date`. */
  loadFleetDailyReports(date: IsoDate): Promise<DailyReportRow[]>;
  loadFleetVehicleDailyReports(vehicleId: number, limit: number, search: string): Promise<(DailyReportRow & { createdAt: Date })[]>;
}

const DOCUMENT_STATUS: Record<AlertStatus, string> = {
  expired: "vencido",
  warning: "por_vencer",
  ok: "vigente",
  not_applicable: "no_aplica",
  inactive: "inactivo",
};

const ITEM_KINDS: Record<ItemKind, string> = { SOAT: "soat", TECNO: "tecnomecanica", POLICY: "poliza", TAX: "impuesto", OIL: "aceite" };

const DRIVER_STATUS_KEYS: Record<DriverStatus, string> = { ACTIVE: "activo", IN_WORKSHOP: "en_taller", INACTIVE: "inactivo" };

/** "En taller" reads as `en_taller`. */
const vehicleStatus = (status: VehicleStatus) => STATUS_LABELS[status].toLowerCase().replaceAll(" ", "_");

const describeDocument = (cell: DocCell) => ({
  vence: cell.date,
  // A warning without a date is a document with nothing on record.
  estado: cell.status === "warning" && !cell.date ? "sin_dato" : DOCUMENT_STATUS[cell.status],
});

const describeDocuments = (v: FleetVehicle) => {
  const row = buildVehicleRow(v);
  return {
    soat: describeDocument(row.soat),
    tecnomecanica: describeDocument(row.tecno),
    poliza: { ...describeDocument(row.policy), tipo: v.policy?.kind ?? null },
  };
};

const describeVehicle = (v: FleetVehicle) => ({
  placa: v.vehicle.plate,
  clase: v.classInfo.name,
  estado: vehicleStatus(v.vehicle.status),
  capacidad_toneladas: v.technical.capacity,
  remolque: v.trailerPlate,
  remolcado_por: v.towedByPlate,
  documentos: describeDocuments(v),
});

/** The dashboard's row, with the documents expiring within `days` also flagged. */
function attentionRow(v: FleetVehicle, today: IsoDate, days: number): DashboardRow {
  const row = buildVehicleRow(v);
  const within = ({ status, date }: DocCell) => ({
    status: status === "ok" && date && daysBetween(today, date) <= days ? ("warning" as const) : status,
    date,
  });
  return {
    plate: row.plate,
    className: row.className,
    ownerName: null,
    ownerGroup: null,
    vehicleStatus: row.vehicleStatus,
    soat: within(row.soat),
    tecno: within(row.tecno),
    policy: within(row.policy),
    tax: { status: row.tax.status, text: row.tax.text },
    nextChange: { status: row.nextChange.status, text: row.nextChange.text },
  };
}

/** The points marked MAL, in form order. Of the driver's condition only the fact that one failed is told. */
function describeFailures(answers: InspectionAnswers) {
  return PREOPERATIONAL_CHECKLIST.flatMap((section) => {
    const failed = section.items.filter((item) => answers[item.id]?.status === "MAL");
    if (failed.length === 0) return [];
    if (section.id === "driver") {
      return [{ seccion: section.title, item: "Punto del conductor (ver en la app)", critico: failed.some((i) => i.critical), observacion: null }];
    }
    return failed.map((item) => ({ seccion: section.title, item: item.label, critico: item.critical, observacion: answers[item.id]?.note ?? null }));
  });
}

const describeInspection = (i: FleetInspectionRow) => ({
  fecha: i.inspectionDate,
  hora: i.inspectionTime,
  placa: i.plate,
  remolque: i.trailerPlate,
  conductor: i.driverName,
  falla_critica: i.hasCriticalFailure,
  fallas: describeFailures(i.answers),
  salida: i.exitDecision?.toLowerCase() ?? "pendiente",
  hora_autorizada: i.exitAuthorizedTime,
  cierre: i.closureDate
    ? { fecha: i.closureDate, orden_trabajo: i.closureWorkOrder, accion: i.closureAction, responsable: i.closureResponsible }
    : null,
});

const describeReport = (r: DailyReportRow, date: IsoDate) => ({
  fecha: date,
  placa: r.plate,
  remolque: r.trailerPlate,
  conductor: r.driverName,
  odometro: r.odometer,
  horas_descanso: r.restHours,
  ruta: r.route,
  ubicacion: r.location,
  combustible: r.fuel,
  mantenimiento_pendiente: r.pendingMaintenance,
});

export function createFleetMcpQueries(repository: FleetMcpRepository, now: () => Date) {
  const loadVehicles = () => repository.loadFleetVehicles(todayInBogota(now()));

  async function findVehicle(query: string) {
    const wanted = normalizePlateQuery(query);
    const found = wanted === "" ? undefined : (await loadVehicles()).find((v) => normalizePlateQuery(v.vehicle.plate) === wanted);
    if (!found) throw new McpQueryError(`No existe un vehículo con placa "${query}".`);
    return found;
  }

  return {
    async vehicles(user: McpUser, input: { buscar?: string; estado?: VehicleStatusFilter; clase?: string; pagina?: number }) {
      assertAllowed(user, "vehiculos");
      const matching = (await loadVehicles())
        .filter((v) => input.estado === undefined || vehicleStatus(v.vehicle.status) === input.estado)
        .filter((v) => matchesQuery([v.classInfo.name], input.clase ?? ""))
        .filter((v) => matchesQuery([v.vehicle.plate, v.classInfo.name], input.buscar ?? ""));
      const { page, paging } = pageOf(matching, input.pagina);
      return { ...paging, vehiculos: page.map(describeVehicle) };
    },

    async vehicle(user: McpUser, input: { placa: string }) {
      assertAllowed(user, "vehiculo");
      const found = await findVehicle(input.placa);
      const { tax } = buildVehicleRow(found);
      return {
        ...describeVehicle(found),
        km: found.vehicle.currentKm,
        conductor: found.driver?.name ?? null,
        impuesto: {
          valor: tax.text,
          estado: tax.status === "warning" ? "sin_dato" : DOCUMENT_STATUS[tax.status],
        },
        alertas_silenciadas: alertsSilenced(found.vehicle.status),
      };
    },

    async expirations(user: McpUser, input: { dias?: number }) {
      assertAllowed(user, "vencimientos_flota");
      const today = todayInBogota(now());
      const days = Math.min(MAX_EXPIRATION_DAYS, Math.max(0, input.dias ?? DEFAULT_EXPIRATION_DAYS));
      const rows = (await loadVehicles()).map((v) => attentionRow(v, today, days));
      // Fewer days than the dashboard's warning: what expires later is left out.
      const items = buildAttentionItems(rows, today).filter((i) => i.status === "expired" || i.daysLeft === null || i.daysLeft <= days);
      return {
        dias: days,
        total: items.length,
        alertas: items.map((i) => ({
          placa: i.plate,
          tipo: ITEM_KINDS[i.kind],
          estado: DOCUMENT_STATUS[i.status],
          dias_restantes: i.daysLeft,
          detalle: i.detail,
        })),
      };
    },

    async inspections(user: McpUser, input: { placa?: string; fecha?: string; buscar?: string; limite?: number }) {
      assertAllowed(user, "preoperacionales");
      const date = input.fecha === undefined ? undefined : assertDate(input.fecha);
      const vehicleId = input.placa === undefined ? undefined : (await findVehicle(input.placa)).vehicle.id;
      const limit = clampLimit(input.limite);
      // One extra row tells whether there are more.
      const rows = await repository.loadFleetInspections({ vehicleId, date, search: parseHistorySearch(input.buscar) }, limit + 1);
      return { hay_mas: rows.length > limit, preoperacionales: rows.slice(0, limit).map(describeInspection) };
    },

    /** By date (today by default), or the latest ones of a plate when no date is given. */
    async dailyReports(user: McpUser, input: { fecha?: string; placa?: string; buscar?: string }) {
      assertAllowed(user, "partes_diarios");
      const date = input.fecha === undefined ? undefined : assertDate(input.fecha);
      const search = parseHistorySearch(input.buscar);
      const vehicle = input.placa === undefined ? null : await findVehicle(input.placa);

      if (vehicle && date === undefined) {
        // One extra row tells whether there are more.
        const rows = await repository.loadFleetVehicleDailyReports(vehicle.vehicle.id, clampLimit(undefined) + 1, search);
        const page = rows.slice(0, clampLimit(undefined));
        return {
          placa: vehicle.vehicle.plate,
          hay_mas: rows.length > page.length,
          partes: page.map((r) => describeReport(r, todayInBogota(r.createdAt))),
        };
      }

      const day = date ?? todayInBogota(now());
      const wanted = vehicle && normalizePlateQuery(vehicle.vehicle.plate);
      const rows = (await repository.loadFleetDailyReports(day))
        .filter((r) => !wanted || [r.plate, r.vehiclePlate, r.trailerPlate].some((p) => p && normalizePlateQuery(p) === wanted))
        .filter((r) => matchesQuery([r.plate, r.driverName, r.pendingMaintenance, r.route, r.location], search));
      return { fecha: day, total: rows.length, partes: rows.map((r) => describeReport(r, day)) };
    },

    async drivers(user: McpUser, input: { buscar?: string }) {
      assertAllowed(user, "conductores");
      // By name or plate only: a match on identity or contact data would confirm it.
      const matching = sortDriverRows(await repository.loadFleetDrivers()).filter((d) => matchesQuery([d.name, ...d.plates], input.buscar ?? ""));
      return {
        total: matching.length,
        conductores: matching.map((d) => ({
          nombre: d.name,
          estado: DRIVER_STATUS_KEYS[d.status],
          activo: d.status === "ACTIVE",
          placas: d.plates,
        })),
      };
    },
  };
}

export type FleetMcpQueries = ReturnType<typeof createFleetMcpQueries>;
