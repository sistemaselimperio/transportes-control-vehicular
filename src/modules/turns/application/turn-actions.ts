"use server";

/**
 * Server actions of the enturnamientos. Each one re-checks the session flags, parses its input with zod
 * and runs a command, which checks permission and window against the stored jornada again: nothing
 * the screen hides or shows is trusted.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireTurns } from "@/lib/session";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { createSignedUploadUrl, supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import { actionFailure } from "@/modules/shared/application/action-failure";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { isTurnFilePath, turnFilePath } from "../domain/turn-files";
import { TurnError } from "../domain/turn-rules";
import { bogotaInstant } from "../domain/turn-window";
import { isFileReferenced, turnRepository } from "../infrastructure/turn-repository";
import { turnActorOf } from "./turn-actor";
import { successResult, type TurnActionResult } from "./turn-action-result";
import { createTurnCommands } from "./turn-commands";
import {
  assignSchema,
  createDaySchema,
  enturnSchema,
  idSchema,
  notFulfilledSchema,
  pathListSchema,
  updateTurnSchema,
  uploadRequestSchema,
  windowTimesSchema,
} from "./turn-schemas";

const commands = createTurnCommands(turnRepository);

const UNIQUE = {
  turn_days_date_uq: "Ya existe una jornada para esa fecha.",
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
    return typeof outcome === "string" ? successResult(outcome) : successResult(outcome.message, outcome.warnings);
  } catch (e) {
    return actionFailure(e, { label: "turns", expected: [TurnError], unique: UNIQUE });
  }
}

/** Opens the jornada of a date (admin). */
export async function createDayAction(fd: FormData): Promise<TurnActionResult> {
  return run(async (actor) => {
    const input = createDaySchema.parse(formValues(fd));
    await commands.createDay(actor, {
      date: input.date,
      opensAt: bogotaInstant(input.date, input.opensTime),
      closesAt: bogotaInstant(input.date, input.closesTime),
    });
    return "Jornada creada.";
  });
}

/** Changes the window of a jornada: extend, close early or reopen (admin). */
export async function updateWindowAction(dayId: number, fd: FormData): Promise<TurnActionResult> {
  return run(async (actor) => {
    const id = idSchema.parse(dayId);
    const times = windowTimesSchema.parse(formValues(fd));
    const day = await turnRepository.findDay(id);
    if (!day) throw new TurnError("La jornada ya no existe. Recarga la página.");
    await commands.updateWindow(actor, id, {
      opensAt: bogotaInstant(day.date, times.opensTime),
      closesAt: bogotaInstant(day.date, times.closesTime),
    });
    return "Horario actualizado.";
  });
}

/** Closes the window right now (admin). */
export async function closeWindowNowAction(dayId: number): Promise<TurnActionResult> {
  return run(async (actor) => {
    const id = idSchema.parse(dayId);
    const day = await turnRepository.findDay(id);
    if (!day) throw new TurnError("La jornada ya no existe. Recarga la página.");
    await commands.updateWindow(actor, id, { opensAt: day.opensAt, closesAt: new Date() });
    return "Jornada cerrada.";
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
    const result = await commands.assign(actor, idSchema.parse(turnId), assignment);
    return { message: assignment.vehicleId === null ? "Solicitud devuelta a pendiente." : "Vehículo asignado.", warnings: result.warnings };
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
