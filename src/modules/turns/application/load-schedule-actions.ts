"use server";

/** Server actions of the loading schedule: each one re-checks the session, parses its input and runs a command. */
import { revalidatePath } from "next/cache";
import { ForbiddenError, loadScheduleAccess, parseRole } from "@/lib/permissions";
import { requireTurns } from "@/lib/session";
import { z } from "zod";
import { loadScheduleRepository } from "../infrastructure/load-schedule-repository";
import { createLoadScheduleCommands, type ScheduleActor } from "./load-schedule-commands";
import { scheduleInputSchema, scheduleSeenSchema } from "./load-schedule-schemas";
import { successResult, type TurnActionResult } from "./turn-action-result";
import { turnFailure } from "./turn-failure";

const commands = createLoadScheduleCommands(loadScheduleRepository);

const eventSchema = z.enum(["depart", "arrive", "undoDepart", "undoArrive", "cancel"]);
const otherVehicleSchema = z.number().int().positive().nullable();

const EVENT_MESSAGES: Record<z.output<typeof eventSchema>, string> = {
  depart: "Salida registrada.",
  arrive: "Llegada registrada.",
  undoDepart: "Salida deshecha.",
  undoArrive: "Llegada deshecha.",
  cancel: "Viaje cancelado.",
};

async function run(fn: (actor: ScheduleActor) => Promise<string>): Promise<TurnActionResult> {
  try {
    const { user } = await requireTurns();
    const access = loadScheduleAccess(parseRole(user.role), user.canAdminTurns, user.canEnturn);
    if (access === null) throw new ForbiddenError();
    const message = await fn({ userId: user.id, access });
    revalidatePath("/enturnamientos");
    return successResult(message);
  } catch (e) {
    return turnFailure(e, "load schedule");
  }
}

export async function createScheduleAction(input: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.create(actor, scheduleInputSchema.parse(input));
    return "Viaje agregado.";
  });
}

export async function updateScheduleAction(seen: unknown, input: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.update(actor, scheduleSeenSchema.parse(seen), scheduleInputSchema.parse(input));
    return "Viaje actualizado.";
  });
}

export async function confirmScheduleAction(seen: unknown, vehicleId: unknown = null): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.confirm(actor, scheduleSeenSchema.parse(seen), otherVehicleSchema.parse(vehicleId));
    return "Viaje confirmado.";
  });
}

export async function applyScheduleEventAction(seen: unknown, event: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    const parsed = eventSchema.parse(event);
    await commands.apply(actor, scheduleSeenSchema.parse(seen), parsed);
    return EVENT_MESSAGES[parsed];
  });
}

export async function deleteScheduleAction(seen: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.remove(actor, scheduleSeenSchema.parse(seen));
    return "Viaje borrado.";
  });
}
