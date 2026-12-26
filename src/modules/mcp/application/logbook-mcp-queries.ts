/**
 * Read-only queries of the logbook (bitácora), for the roles that see that section. Nothing of the petty
 * cash a service may come from is returned: that belongs to whoever registered it.
 */
import { LOGBOOK_SEARCH_MAX, normalizePlateQuery, serviceKindForTerm, type CostSummary, type ServiceKind, type ServiceRow } from "@/modules/logbook/domain/logbook";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { assertAllowed, assertDate, clampLimit, McpQueryError, type McpUser } from "./mcp-access";

export interface LogbookMcpScope {
  vehicleId?: number;
  from?: IsoDate | null;
  to?: IsoDate | null;
  kind?: ServiceKind | null;
  search?: string;
  searchKind?: ServiceKind | null;
}

export interface LogbookMcpRepository {
  /** Every plate of the fleet, as stored. */
  loadPlates(): Promise<string[]>;
  findVehicleIdByPlate(plate: string): Promise<number | null>;
  loadServiceRows(scope: LogbookMcpScope, limit?: number): Promise<ServiceRow[]>;
  summarizeServices(scope: LogbookMcpScope): Promise<CostSummary>;
}

const describeSummary = (s: CostSummary) => ({ registros: s.count, total: s.total, sin_precio: s.withoutPrice });

export function createLogbookMcpQueries(repository: LogbookMcpRepository) {
  async function findVehicle(query: string) {
    const wanted = normalizePlateQuery(query);
    const plate = wanted === "" ? undefined : (await repository.loadPlates()).find((p) => normalizePlateQuery(p) === wanted);
    const id = plate === undefined ? null : await repository.findVehicleIdByPlate(plate);
    if (plate === undefined || id === null) throw new McpQueryError(`No existe un vehículo con placa "${query}".`);
    return { id, plate };
  }

  return {
    async vehicleServices(user: McpUser, input: { placa: string; buscar?: string; limite?: number }) {
      assertAllowed(user, "bitacora_vehiculo");
      const vehicle = await findVehicle(input.placa);
      const search = (input.buscar ?? "").trim().slice(0, LOGBOOK_SEARCH_MAX).trim();
      const limit = clampLimit(input.limite);
      // One extra row tells whether there are more.
      const rows = await repository.loadServiceRows({ vehicleId: vehicle.id, search, searchKind: serviceKindForTerm(search) }, limit + 1);
      return {
        placa: vehicle.plate,
        hay_mas: rows.length > limit,
        servicios: rows.slice(0, limit).map((s) => ({
          fecha: s.date,
          tipo: s.kind,
          descripcion: s.description,
          proveedor: s.provider,
          km: s.km,
          precio: s.price,
          notas: s.notes,
        })),
      };
    },

    async logbookSummary(user: McpUser, input: { desde?: string; hasta?: string; placa?: string }) {
      assertAllowed(user, "resumen_bitacora");
      const from = input.desde === undefined ? null : assertDate(input.desde);
      const to = input.hasta === undefined ? null : assertDate(input.hasta);
      if (from && to && to < from) throw new McpQueryError("La fecha final es anterior a la inicial.");
      const vehicle = input.placa === undefined ? null : await findVehicle(input.placa);
      // By vehicle id: the totals do not join the vehicles, so they cannot filter by plate.
      const scope: LogbookMcpScope = { from, to, vehicleId: vehicle?.id };
      const [preventive, corrective] = await Promise.all([
        repository.summarizeServices({ ...scope, kind: "PREVENTIVE" }),
        repository.summarizeServices({ ...scope, kind: "CORRECTIVE" }),
      ]);
      return {
        desde: from,
        hasta: to,
        placa: vehicle?.plate ?? null,
        preventivo: describeSummary(preventive),
        correctivo: describeSummary(corrective),
        total: {
          registros: preventive.count + corrective.count,
          total: preventive.total + corrective.total,
          sin_precio: preventive.withoutPrice + corrective.withoutPrice,
        },
      };
    },
  };
}

export type LogbookMcpQueries = ReturnType<typeof createLogbookMcpQueries>;
