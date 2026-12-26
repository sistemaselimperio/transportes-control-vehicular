/**
 * Read-only queries of a vehicle's maintenance, as its file (flota/[placa]) shows it to whoever sees the
 * fleet: oil changes, the tire and fuel records of the logbook and the tire positions of a trailer. The
 * services are the logbook's own tools. Built field by field: no drivers, files or petty cash data.
 */
import { alertsSilenced } from "@/modules/alerts/domain/alert-status";
import type { FuelRow, OilRow, TireRow } from "@/modules/logbook/domain/logbook";
import { normalizePlateQuery } from "@/modules/logbook/domain/logbook";
import { nextOilChange } from "@/modules/maintenance/domain/oil-change";
import { daysBetween, todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { eventPrice, type TireEventRow, type TireEventType } from "@/modules/trailer-tires/domain/tire-events";
import { positionLabel } from "@/modules/trailer-tires/domain/tire-positions";
import { isTrailerClass } from "@/modules/vehicles/domain/trailer";
import { buildVehicleRow } from "@/modules/vehicles/domain/vehicle-row";
import type { FleetVehicle } from "./fleet-mcp-queries";
import { assertAllowed, clampLimit, McpQueryError, pageOf, type McpUser } from "./mcp-access";

export interface MaintenanceMcpRepository {
  loadFleetVehicles(today: IsoDate): Promise<FleetVehicle[]>;
  /** Newest first, at most `limit`, like the two below. */
  loadOilChanges(vehicleId: number, limit: number): Promise<OilRow[]>;
  loadTireChanges(vehicleId: number, limit: number): Promise<TireRow[]>;
  loadFuelFills(vehicleId: number, limit: number): Promise<FuelRow[]>;
  /** Every tire position event of a trailer, newest first. */
  loadTrailerTireEvents(vehicleId: number): Promise<TireEventRow[]>;
}

/** Rows of each history when none are asked. */
export const DEFAULT_HISTORY = 10;

const EVENT_KEYS: Record<TireEventType, string> = { CHANGE: "cambio", REPAIR: "reparacion", ROTATION: "rotacion", INSPECTION: "inspeccion" };
const CONDITION_KEYS = { GOOD: "bueno", FAIR: "regular", BAD: "malo" } as const;

/** The next oil change of a vehicle and how far it is; null for a trailer, which has no engine. */
function nextChange(v: FleetVehicle, today: IsoDate) {
  if (isTrailerClass(v.classInfo.name)) return null;
  const { status, text } = buildVehicleRow(v).nextChange;
  const last = v.lastOil;
  const computed =
    last &&
    nextOilChange({
      last,
      interval: { months: last.intervalMonths ?? v.classInfo.oilIntervalMonths, km: last.intervalKm ?? v.classInfo.oilIntervalKm },
      mode: v.vehicle.odometerWorking ? v.vehicle.oilMode : "date",
    });
  const km = last?.nextKm ?? computed?.nextKm ?? null;
  const date = last?.nextDate ?? computed?.nextDate ?? null;
  return {
    estado: status === "expired" ? "vencido" : status === "warning" ? "por_vencer" : status === "ok" ? "al_dia" : "no_aplica",
    detalle: text,
    km,
    fecha: date,
    km_restantes: km !== null && v.vehicle.currentKm !== null && v.vehicle.odometerWorking ? km - v.vehicle.currentKm : null,
    dias_restantes: date ? daysBetween(today, date) : null,
  };
}

const describeOil = (o: OilRow) => ({
  fecha: o.date,
  km: o.km,
  proximo_km: o.nextKm,
  proximo_fecha: o.nextDate,
  precio: o.price,
  notas: o.notes,
  insumos: o.items.map((i) => ({ cantidad: i.quantity, detalle: i.detail })),
});

const describeTireChange = (t: TireRow) => ({
  fecha: t.date,
  cantidad: t.quantity,
  referencia: t.reference,
  proveedor: t.provider,
  precio: t.price,
  notas: t.notes,
});

const describeFuel = (f: FuelRow) => ({ fecha: f.date, galones: f.gallons, urea: f.urea, valor: f.amount, proveedor: f.provider });

const describeTireEvent = (e: TireEventRow) => ({
  fecha: e.date,
  tipo: EVENT_KEYS[e.type],
  posicion: positionLabel(e.position),
  posicion_destino: e.type === "ROTATION" ? positionLabel(e.counterpart) : null,
  referencia: e.type === "CHANGE" ? e.reference : null,
  proveedor: e.type === "CHANGE" || e.type === "REPAIR" ? e.provider : null,
  precio: eventPrice(e),
  profundidad_mm: e.type === "INSPECTION" ? e.treadDepthMm : null,
  presion_psi: e.type === "INSPECTION" ? e.pressurePsi : null,
  estado_llanta: e.type === "INSPECTION" && e.condition ? CONDITION_KEYS[e.condition] : null,
  notas: e.notes ?? null,
});

/** `rows` was read with one more than `limit`, which tells whether there are more. */
const history = <T, R>(rows: readonly T[], limit: number, describe: (row: T) => R) => ({
  hay_mas: rows.length > limit,
  filas: rows.slice(0, limit).map(describe),
});

export function createMaintenanceMcpQueries(repository: MaintenanceMcpRepository, now: () => Date) {
  const today = () => todayInBogota(now());

  return {
    async vehicleMaintenance(user: McpUser, input: { placa: string; limite?: number }) {
      assertAllowed(user, "mantenimiento_vehiculo");
      const day = today();
      const wanted = normalizePlateQuery(input.placa);
      const found = wanted === "" ? undefined : (await repository.loadFleetVehicles(day)).find((v) => normalizePlateQuery(v.vehicle.plate) === wanted);
      if (!found) throw new McpQueryError(`No existe un vehículo con placa "${input.placa}".`);

      const { id } = found.vehicle;
      const limit = clampLimit(input.limite, DEFAULT_HISTORY);
      const trailer = isTrailerClass(found.classInfo.name);
      const [oil, tires, fuel, events] = await Promise.all([
        trailer ? null : repository.loadOilChanges(id, limit + 1),
        repository.loadTireChanges(id, limit + 1),
        trailer ? null : repository.loadFuelFills(id, limit + 1),
        trailer ? repository.loadTrailerTireEvents(id) : null,
      ]);
      return {
        placa: found.vehicle.plate,
        clase: found.classInfo.name,
        km_actual: found.vehicle.currentKm,
        proximo_cambio: nextChange(found, day),
        cambios_aceite: oil && history(oil, limit, describeOil),
        cambios_llantas: history(tires, limit, describeTireChange),
        tanqueos: fuel && history(fuel, limit, describeFuel),
        llantas_remolque: events && history(events, limit, describeTireEvent),
      };
    },

    /** The oil changes overdue or due soon; parked and sold vehicles raise nothing, as in the fleet alerts. */
    async pendingMaintenance(user: McpUser, input: { pagina?: number }) {
      assertAllowed(user, "mantenimientos_pendientes");
      const day = today();
      const due = (await repository.loadFleetVehicles(day))
        .filter((v) => !alertsSilenced(v.vehicle.status))
        .flatMap((v) => {
          const next = nextChange(v, day);
          if (!next || (next.estado !== "vencido" && next.estado !== "por_vencer")) return [];
          return [{ placa: v.vehicle.plate, clase: v.classInfo.name, ...next, ultimo_cambio: v.lastOil?.date ?? null, km_actual: v.vehicle.currentKm }];
        })
        .sort((a, b) => Number(b.estado === "vencido") - Number(a.estado === "vencido") || a.placa.localeCompare(b.placa));
      const { page, paging } = pageOf(due, input.pagina);
      return { ...paging, vehiculos: page };
    },
  };
}

export type MaintenanceMcpQueries = ReturnType<typeof createMaintenanceMcpQueries>;
