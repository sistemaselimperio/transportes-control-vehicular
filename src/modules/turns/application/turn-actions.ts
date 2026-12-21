"use server";

/**
 * Server actions of the enturnamientos. Each one re-checks the session flags, parses its input with zod
 * and runs a command, which checks permission and window against the stored jornada again: nothing
 * the screen hides or shows is trusted.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { expireAfterAction } from "@/lib/cache-invalidation";
import { requireTurns } from "@/lib/session";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { createSignedUploadUrl, supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import { actionFailure } from "@/modules/shared/application/action-failure";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { isTurnFilePath, turnFilePath } from "../domain/turn-files";
import { TurnError } from "../domain/turn-rules";
import { isFileReferenced, turnRepository } from "../infrastructure/turn-repository";
import { turnActorOf } from "./turn-actor";
import { successResult, type TurnActionResult } from "./turn-action-result";
import { createTurnCommands } from "./turn-commands";
import {
  assignSchema,
  enturnSchema,
  idSchema,
  notFulfilledSchema,
  pathListSchema,
  receptionSchema,
  updateTurnSchema,
  uploadRequestSchema,
} from "./turn-schemas";

const commands = createTurnCommands(turnRepository);

const UNIQUE = {
  turn_days_date_uq: "Ya hay un horario de pedidos para esa fecha.",
  turns_remission_active_uq: "Esa remisión ya tiene una solicitud activa.",
  turn_stops_remission_active_uq: "Esa remisión ya tiene una solicitud activa.",
  turn_stops_turn_position_uq: "La solicitud cambió mientras la editabas. Recarga la página.",
};

const formValues = (fd: FormData) => Object.fromEntries(fd.entries());

/** A command's outcome: the success message, or the message with the warnings it raised. */
type Outcome = string | { message: string; warnings: readonly string[] };

async function run(fn: (actor: ReturnType<typeof turnActorOf>) => Promise<Outcome>): Promise<TurnActionResult> {
  try {
    const session = await requireTurns();
    const outcome = await fn(turnActorOf(session));
    revalidatePath("/enturnamientos");
    // The clients list counts arrivals (fulfilled turns), so any turn write expires it.
    expireAfterAction({ kind: "turn" });
    return typeof outcome === "string" ? successResult(outcome) : successResult(outcome.message, outcome.warnings);
  } catch (e) {
    return actionFailure(e, { label: "turns", expected: [TurnError], unique: UNIQUE });
  }
}

/**
 * Saves what is received TODAY (admin): the next working day's early hours and today's same-day window, creating
 * the rows that do not exist. Both rows are written in one transaction.
 */
export async function saveReceptionAction(fd: FormData): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.saveReception(actor, receptionSchema.parse(formValues(fd)));
    return "Horario actualizado.";
  });
}

/** Stops receiving requests now (admin): closes whichever of today's same-day window and the next day's early window are open. */
export async function closeReceptionNowAction(): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.closeReceptionNow(actor);
    return "Se dejó de recibir pedidos.";
  });
}

export type PrepareUploadResult = { ok: true; path: string; uploadUrl: string } | { ok: false; error: string };

/**
 * A signed URL the browser uploads the original remission to, directly to storage: a scanned PDF does not
 * fit in a server-action body. The stored type is judged by its bytes when the file is served.
 */
export async function prepareTurnUploadAction(request: unknown): Promise<PrepareUploadResult> {
  try {
    const session = await requireTurns();
    turnActorOf(session);
    const item = uploadRequestSchema.parse(request);
    if (!(ALLOWED_MIME as readonly string[]).includes(item.mimeType)) throw new TurnError("Solo se permiten archivos PDF, JPG, PNG o WebP.");
    if (item.size <= 0) throw new TurnError("El archivo está vacío.");
    if (item.size > MAX_FILE_BYTES) throw new TurnError("El archivo supera el límite de 4 MB.");
    const path = turnFilePath(todayInBogota(), randomUUID(), item.mimeType);
    return { ok: true, path, uploadUrl: await createSignedUploadUrl(path) };
  } catch (e) {
    const failure = actionFailure(e, { label: "turn uploads", expected: [TurnError] });
    return { ok: false, error: failure.error };
  }
}

/** Removes uploaded files whose request was never created, unless a request already uses them. */
export async function discardTurnUploadsAction(paths: unknown): Promise<void> {
  try {
    await requireTurns();
    const unused: string[] = [];
    for (const path of pathListSchema.parse(paths)) {
      if (isTurnFilePath(path) && !(await isFileReferenced(path))) unused.push(path);
    }
    if (unused.length > 0) await supabaseFileStorage.remove(unused);
  } catch (e) {
    console.error("turn discard uploads failed", e);
  }
}

export type CheckRemissionResult = { ok: true; number: string | null; taken: boolean } | { ok: false; error: string };

/** Whether a live request already holds this remission number (other than `exceptTurnId`, the one being edited): the review marks it before saving. */
export async function checkRemissionAction(raw: unknown, exceptTurnId?: number | null): Promise<CheckRemissionResult> {
  try {
    const session = await requireTurns();
    const text = typeof raw === "string" ? raw.slice(0, 80) : "";
    const except = idSchema.nullish().parse(exceptTurnId) ?? null;
    return { ok: true, ...(await commands.isRemissionTaken(turnActorOf(session), text, except)) };
  } catch (e) {
    const failure = actionFailure(e, { label: "turn remission check", expected: [TurnError] });
    return { ok: false, error: failure.error };
  }
}

/** Creates a request: the hour, the note and its stops in order (each with its remission, already uploaded, place and weight). */
export async function enturnAction(input: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.enturn(actor, enturnSchema.parse(input));
    return "Solicitud creada.";
  });
}

/** Saves a request as its form leaves it: hour, note and every stop (reordered, edited, added or cancelled). */
export async function updateTurnAction(turnId: number, input: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.updateTurn(actor, idSchema.parse(turnId), updateTurnSchema.parse(input));
    return "Solicitud actualizada.";
  });
}

/** Cancels one stop of a request; the last active one cancels the whole request. */
export async function cancelStopAction(turnId: number, stopId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.cancelStop(actor, idSchema.parse(turnId), idSchema.parse(stopId));
    return "Parada cancelada.";
  });
}

/** Assigns or changes the vehicle of a request (with the expected duration), or null to take it back to pendiente (admin). */
export async function assignTurnAction(turnId: number, input: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    const assignment = assignSchema.parse(input);
    await commands.assign(actor, idSchema.parse(turnId), assignment);
    return assignment.vehicleId === null ? "Solicitud devuelta a pendiente." : "Vehículo asignado.";
  });
}

/** Salió: the vehicle left (admin). */
export async function departTurnAction(turnId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.depart(actor, idSchema.parse(turnId));
    return "Salida registrada.";
  });
}

/** Llegó: the trip is fulfilled (admin). */
export async function arriveTurnAction(turnId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.arrive(actor, idSchema.parse(turnId));
    return "Llegada registrada.";
  });
}

/** Deshacer salida: back to asignado (admin). */
export async function undoDepartTurnAction(turnId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.undoDepart(actor, idSchema.parse(turnId));
    return "Salida deshecha.";
  });
}

/** Deshacer llegada: back to en camino, or asignado when it never left (admin). */
export async function undoArriveTurnAction(turnId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.undoArrive(actor, idSchema.parse(turnId));
    return "Llegada deshecha.";
  });
}

/** No cumplido: the trip did not happen, with a short reason (admin). */
export async function notFulfilledTurnAction(turnId: number, reason: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.markNotFulfilled(actor, idSchema.parse(turnId), notFulfilledSchema.parse(reason));
    return "Solicitud marcada como no cumplida.";
  });
}

export async function cancelTurnAction(turnId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.cancel(actor, idSchema.parse(turnId));
    return "Solicitud cancelada.";
  });
}

export async function deleteTurnAction(turnId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.deleteTurn(actor, idSchema.parse(turnId));
    return "Solicitud borrada.";
  });
}
