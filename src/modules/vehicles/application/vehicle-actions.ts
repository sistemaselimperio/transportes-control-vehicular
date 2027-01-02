"use server";

/**
 * Server actions for the vehicle detail page. Each one
 * re-checks the session, parses the form with zod, runs a command use case and
 * expires the cached reads that show vehicle data.
 */
import type { ZodType } from "zod";
import { ZodError } from "zod";
import { expireAfterAction } from "@/lib/cache-invalidation";
import { ForbiddenError } from "@/lib/permissions";
import { requireCapacityEditor, requireDocumentRenewer, requireDriverAssigner, requireStatusChanger, requireVehicleDeleter, requireVehicleEditor, requireVehicleTransferer } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { RuleError } from "../domain/vehicle-rules";
import { vehicleCommandRepository } from "../infrastructure/vehicle-command-repository";
import { getVehicleActionContext, type VehicleActionContext } from "./vehicle-queries";
import {
  assignDriverSchema,
  bulkStatusSchema,
  capacitySchema,
  oilChangeSchema,
  oilChangeIdSchema,
  plateSchema,
  renewDocumentSchema,
  sellSchema,
  statusSchema,
  technicalDataSchema,
  trailerSchema,
  transferOwnerSchema,
  updateKmSchema,
  updateTaxSchema,
} from "./vehicle-action-schemas";
import { createVehicleCommands, type CommandResult } from "./vehicle-commands";
import type { OwnerTarget } from "./vehicle-ports";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const commands = createVehicleCommands(vehicleCommandRepository, todayInBogota);

function parse<T>(schema: ZodType<T>, data: unknown): T {
  return schema.parse(data);
}

const formValues = (fd: FormData) => Object.fromEntries(fd.entries());

/** `guard` decides who may run the command; every vehicle write needs a vehicle editor except the driver, capacity, status, documents and tax changes and deletion. */
async function run(fn: () => Promise<CommandResult>, guard: () => Promise<unknown> = requireVehicleEditor): Promise<ActionResult> {
  try {
    await guard();
    const result = await fn();
    expireAfterAction({ kind: "vehicle" });
    return { ok: true, message: result.message };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    if (e instanceof ZodError) {
      return { ok: false, error: e.issues[0]?.message ?? "Revisa los datos ingresados." };
    }
    if (e instanceof ForbiddenError) return { ok: false, error: e.message };
    if (e instanceof Error && e.message === "No autorizado") {
      return { ok: false, error: "Tu sesión expiró. Vuelve a iniciar sesión." };
    }
    console.error("vehicle action failed", e);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
  }
}

/**
 * Run after a write through the vehicles API (create, edit, plate change). Route Handlers expire the
 * server cache but cannot reach the browser's Client Cache; `updateTag` in a Server Action does, so
 * screens already prefetched (the fleet list) stop showing the old plate.
 */
export async function expireVehicleViewsAction(): Promise<void> {
  await requireVehicleEditor();
  expireAfterAction({ kind: "vehicle" });
}

/**
 * Read-only: what the action forms need for one vehicle. Lets the "Hoy" quick
 * actions open a form for any plate without loading every vehicle's context.
 */
export async function loadActionContextAction(plate: string): Promise<VehicleActionContext | null> {
  try {
    await requireVehicleEditor();
    return await getVehicleActionContext(parse(plateSchema, plate));
  } catch (e) {
    console.error("action context failed", e);
    return null;
  }
}

export async function renewDocumentAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(renewDocumentSchema, formValues(fd));
    return commands.renewDocument(parse(plateSchema, plate), {
      type: v.type,
      policyKind: v.policyKind,
      expiresOn: v.expiresOn,
      notApplicable: v.notApplicable,
    });
  }, requireDocumentRenewer);
}

export async function updateTaxAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(updateTaxSchema, formValues(fd));
    return commands.updateTax(parse(plateSchema, plate), { kind: v.kind, year: v.year });
  }, requireDocumentRenewer);
}

export async function registerOilChangeAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(oilChangeSchema, formValues(fd));
    return commands.registerOilChange(parse(plateSchema, plate), {
      date: v.date,
      km: v.km,
      notes: v.notes,
      price: v.price,
      items: v.items,
      interval: { months: v.intervalMonths, km: v.intervalKm },
    });
  });
}

export async function updateOilChangeAction(id: number, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(oilChangeSchema, formValues(fd));
    return commands.updateOilChange(parse(oilChangeIdSchema, id), {
      date: v.date,
      km: v.km,
      notes: v.notes,
      price: v.price,
      items: v.items,
      interval: { months: v.intervalMonths, km: v.intervalKm },
    });
  });
}

export async function deleteOilChangeAction(id: number): Promise<ActionResult> {
  return run(async () => commands.deleteOilChange(parse(oilChangeIdSchema, id)));
}

export async function updateTechnicalDataAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () =>
    commands.updateTechnicalData(parse(plateSchema, plate), parse(technicalDataSchema, formValues(fd))),
  );
}

/** Capacity in tons: open to staff too, so it has its own guard instead of the vehicle editor's. */
export async function updateCapacityAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(capacitySchema, formValues(fd));
    return commands.updateCapacity(parse(plateSchema, plate), v.capacity);
  }, requireCapacityEditor);
}

export async function updateKmAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(updateKmSchema, formValues(fd));
    return commands.updateKm(parse(plateSchema, plate), {
      odometerWorking: !v.odometerBroken,
      km: v.km,
    });
  });
}

/** Open to staff too, so it has its own guard instead of the vehicle editor's. */
export async function changeStatusAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(statusSchema, formValues(fd));
    return commands.changeStatus(parse(plateSchema, plate), v.status);
  }, requireStatusChanger);
}

/** The fleet list's multi-select: one status (never SOLD) for several vehicles. Same guard as the single change. */
export async function changeStatusBulkAction(input: { plates: string[]; status: string }): Promise<ActionResult> {
  return run(async () => {
    const v = parse(bulkStatusSchema, input);
    return commands.changeStatusBulk(v.plates, v.status);
  }, requireStatusChanger);
}

/** Anchors the chosen trailer to this tractor, or clears it when none is chosen. */
export async function setTrailerAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(trailerSchema, formValues(fd));
    return commands.setTrailer(parse(plateSchema, plate), v.trailer);
  });
}

export async function assignDriverAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(assignDriverSchema, formValues(fd));
    if (v.mode === "none") return commands.removeDriver(parse(plateSchema, plate), v.date);
    return commands.assignDriver(parse(plateSchema, plate), {
      date: v.date,
      driver:
        v.mode === "existing"
          ? { kind: "existing", id: v.driverId! }
          : { kind: "new", name: v.name!, nationalId: v.nationalId, phone: v.phone },
    });
  }, requireDriverAssigner);
}

function ownerTarget(v: ReturnType<typeof transferOwnerSchema.parse>): OwnerTarget {
  if (v.owner === "IMPERIO") return { kind: "imperio" };
  if (v.owner === "NEW") return { kind: "new", name: v.newName!, documentNumber: v.newDocument };
  return { kind: "existing", id: Number(v.owner) };
}

export async function transferOwnerAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(transferOwnerSchema, formValues(fd));
    return commands.transferOwner(parse(plateSchema, plate), ownerTarget(v), v.date);
  }, requireVehicleTransferer);
}

export async function sellVehicleAction(plate: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = parse(sellSchema, formValues(fd));
    return commands.sellVehicle(parse(plateSchema, plate), {
      date: v.date,
      buyer: v.buyer,
      price: v.price,
      notes: v.notes,
    });
  }, requireVehicleTransferer);
}

/** Removes every vehicle and, by cascade, all its history (documents, maintenance, fuel, sales, files, links). */
export async function deleteAllVehiclesAction(): Promise<ActionResult> {
  return run(async () => commands.deleteAllVehicles(), requireVehicleDeleter);
}
