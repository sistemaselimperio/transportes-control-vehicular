/**
 * Command use cases for the logbook records (services, tire changes, fuel fills).
 * They validate the business rules and delegate persistence to the
 * `LogbookRepository` port, so they are unit-testable with an in-memory fake.
 */
import type { IsoDate } from "@/modules/shared/domain/dates";
import { assertEditable, assertNotFuture, RuleError } from "@/modules/vehicles/domain/vehicle-rules";
import type { BulkKind, DateRange, EntryKind, LogbookRepository, LogbookValues, VehicleRef } from "./logbook-ports";

export interface CommandResult {
  message: string;
}

const CREATED: Record<EntryKind, string> = {
  service: "Mantenimiento registrado.",
  tire: "Cambio de llantas registrado.",
  fuel: "Tanqueo registrado.",
};

/** What each list is called in the bulk-delete message. */
const BULK_NAMES: Record<BulkKind, string> = {
  service: "mantenimiento",
  oil: "aceite",
  tire: "llantas",
  fuel: "combustible",
};

/** A record sent from a petty-cash expense is read-only here: the expense is its source of truth. */
const FROM_PETTY_CASH = "Este registro viene de la caja menor; corrígelo desde la planilla.";

export function createLogbookCommands(repo: LogbookRepository, today: () => IsoDate) {
  /** The vehicle of an existing record, which must still accept changes. */
  async function loadEntryVehicle(kind: EntryKind, id: number): Promise<VehicleRef> {
    const vehicle = await repo.findEntryVehicle(kind, id);
    if (!vehicle) throw new RuleError("El registro ya no existe.");
    if (await repo.isFromPettyCash(kind, id)) throw new RuleError(FROM_PETTY_CASH);
    assertEditable(vehicle.status);
    return vehicle;
  }

  return {
    async create<K extends EntryKind>(kind: K, plate: string, values: LogbookValues[K]): Promise<CommandResult> {
      const vehicle = await repo.findVehicle(plate);
      if (!vehicle) throw new RuleError(`El vehículo ${plate} no existe.`);
      assertEditable(vehicle.status);
      if (kind === "tire" && vehicle.isTrailer) {
        throw new RuleError(
          `${plate} es un remolque: registra sus llantas por posición en la pestaña Llantas de su ficha.`,
        );
      }
      if (kind === "fuel" && vehicle.isTrailer) {
        throw new RuleError(`${plate} es un remolque: no lleva registro de combustible.`);
      }
      assertNotFuture(values.date, today());
      await repo.create(kind, vehicle.id, values);
      return { message: CREATED[kind] };
    },
    async update<K extends EntryKind>(kind: K, id: number, values: LogbookValues[K]): Promise<CommandResult> {
      await loadEntryVehicle(kind, id);
      assertNotFuture(values.date, today());
      await repo.update(kind, id, values);
      return { message: "Registro actualizado." };
    },
    async remove(kind: EntryKind, id: number): Promise<CommandResult> {
      await loadEntryVehicle(kind, id);
      await repo.remove(kind, id);
      return { message: "Registro eliminado." };
    },
    /** Clears one list of one vehicle inside a period; the vehicle must still accept changes. */
    async removeAll(kind: BulkKind, plate: string, range: DateRange): Promise<CommandResult> {
      const vehicle = await repo.findVehicle(plate);
      if (!vehicle) throw new RuleError(`El vehículo ${plate} no existe.`);
      assertEditable(vehicle.status);
      if (kind === "service") {
        // Rejected, not skipped: the count the user confirmed is exactly what would be deleted.
        const linked = await repo.countFromPettyCash(vehicle.id, range);
        if (linked > 0) {
          const them = linked === 1 ? "1 registro viene" : `${linked} registros vienen`;
          throw new RuleError(`${them} de la caja menor: corrígel${linked === 1 ? "o" : "os"} desde la planilla. No se eliminó nada.`);
        }
      }
      const count = await repo.removeMany(kind, vehicle.id, range);
      if (count === 0) throw new RuleError("No hay registros para eliminar.");
      const what = count === 1 ? "Se eliminó 1 registro" : `Se eliminaron ${count} registros`;
      return { message: `${what} de ${BULK_NAMES[kind]}.` };
    },
  };
}

export type LogbookCommands = ReturnType<typeof createLogbookCommands>;
