"use server";

/** Server actions of the mule allotment: each one re-checks the session, parses its input and runs a command. */
import { revalidatePath } from "next/cache";
import { canAdminTurns, ForbiddenError } from "@/lib/permissions";
import { requireTurns } from "@/lib/session";
import { z } from "zod";
import { muleKey, muleScheduleWarning, type MuleClash } from "../domain/mule-allotment";
import { muleAllotmentRepository } from "../infrastructure/mule-allotment-repository";
import { createMuleCommands, type MuleActor } from "./mule-allotment-commands";
import { loadMuleGroups } from "./mule-allotment-queries";
import { assignMuleSchema, dropMuleSchema, muleDateSchema, muleGroupSchema, muleSeenSchema, muleStatusSchema, muleVehicleIdSchema, undoMuleSchema, type MuleUndo } from "./mule-allotment-schemas";
import { successResult, type TurnActionResult } from "./turn-action-result";
import { turnFailure } from "./turn-failure";

const commands = createMuleCommands(muleAllotmentRepository);

/** An assignment that needs decisions answers with its clashes instead of a result. */
export type AssignMuleResult = TurnActionResult | { ok: false; error: string; clashes: MuleClash[] };

const CLASH_ERROR = "Elige qué hacer con cada día que ya tiene grupo.";

/** A drop also answers what puts it back; null when nothing changed. */
export type DropMuleResult = { ok: true; undo: MuleUndo | null } | { ok: false; error: string; clashes?: MuleClash[] };

/** Checks the session and turns a throw into its message. */
async function asAdmin<T>(fn: (actor: MuleActor) => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    const { user } = await requireTurns();
    const actor = { userId: user.id, canAdmin: canAdminTurns(user.canAdminTurns) };
    if (!actor.canAdmin) throw new ForbiddenError();
    return await fn(actor);
  } catch (e) {
    const failure = turnFailure(e, "mule allotment");
    return { ok: false, error: failure.ok ? "" : failure.error };
  }
}

/** `fn` answers the success message, or the clashes that stopped it. */
async function run(fn: (actor: MuleActor) => Promise<string | MuleClash[]>): Promise<AssignMuleResult> {
  return asAdmin(async (actor): Promise<AssignMuleResult> => {
    const outcome = await fn(actor);
    if (typeof outcome !== "string") return { ok: false, error: CLASH_ERROR, clashes: outcome };
    revalidatePath("/enturnamientos");
    return successResult(outcome);
  });
}

export async function dropMuleAction(input: unknown): Promise<DropMuleResult> {
  return asAdmin(async (actor): Promise<DropMuleResult> => {
    const drop = dropMuleSchema.parse(input);
    let undo: MuleUndo | null;
    if (drop.kind === "assign") {
      const result = await commands.place(actor, drop);
      if (!result.ok) return { ok: false, error: CLASH_ERROR, clashes: result.clashes };
      undo = result.undo;
    } else {
      undo = drop.kind === "move" ? await commands.move(actor, drop.seen, drop.group) : await commands.remove(actor, drop.seen);
    }
    revalidatePath("/enturnamientos");
    return { ok: true, undo };
  });
}

export async function undoMuleAction(undo: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.undo(actor, undoMuleSchema.parse(undo));
    return "Cambio deshecho.";
  });
}

export async function assignMuleAction(input: unknown): Promise<AssignMuleResult> {
  return run(async (actor) => {
    const result = await commands.assign(actor, assignMuleSchema.parse(input));
    if (!result.ok) return result.clashes;
    if (result.changed === 0) return "No había nada que cambiar.";
    if (result.skipped === 0) return "Mula asignada.";
    return `Mula asignada. ${result.skipped === 1 ? "Se saltó 1 domingo o festivo." : `Se saltaron ${result.skipped} domingos y festivos.`}`;
  });
}

export async function moveMuleAction(seen: unknown, group: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.move(actor, muleSeenSchema.parse(seen), muleGroupSchema.parse(group));
    return "Grupo cambiado.";
  });
}

export async function setMuleStatusAction(seen: unknown, status: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    const parsed = muleStatusSchema.parse(status);
    await commands.setStatus(actor, muleSeenSchema.parse(seen), parsed);
    return parsed === "confirmada" ? "Mula confirmada." : "Mula marcada como pendiente.";
  });
}

export async function saveMuleCommentAction(seen: unknown, comment: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.setComment(actor, muleSeenSchema.parse(seen), z.string().parse(comment));
    return "Comentario guardado.";
  });
}

export async function confirmMuleDayAction(date: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    const { confirmed, skipped } = await commands.confirmDay(actor, muleDateSchema.parse(date));
    const done = confirmed === 1 ? "Se confirmó 1 mula." : `Se confirmaron ${confirmed} mulas.`;
    return skipped === 0 ? done : `${done} ${skipped === 1 ? "Se omitió 1 que no está activa." : `Se omitieron ${skipped} que no están activas.`}`;
  });
}

export async function removeMuleAction(seen: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.remove(actor, muleSeenSchema.parse(seen));
    return "Mula quitada de ese día.";
  });
}

export async function saveMuleNoteAction(date: unknown, note: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.saveNote(actor, muleDateSchema.parse(date), z.string().parse(note));
    return "Nota guardada.";
  });
}

/** The loading schedule's warning for any date its form can pick; null when there is none or it cannot be read. */
export async function muleScheduleWarningAction(date: unknown, vehicleId: unknown): Promise<string | null> {
  try {
    await requireTurns();
    const day = muleDateSchema.parse(date);
    const id = muleVehicleIdSchema.parse(vehicleId);
    return muleScheduleWarning((await loadMuleGroups([day]))[muleKey(day, id)]);
  } catch (e) {
    console.error("the mule warning could not be read", e);
    return null;
  }
}
