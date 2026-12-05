"use server";

/**
 * Server actions of the company points page. Each one re-checks the session flags (administers the turns, or
 * has to pick a point), parses its input with zod and runs a command, which checks permission again.
 */
import { revalidatePath } from "next/cache";
import { requireCompanyPoints } from "@/lib/session";
import { actionFailure } from "@/modules/shared/application/action-failure";
import { TurnError } from "../domain/turn-rules";
import { companyPointRepository } from "../infrastructure/company-point-repository";
import { createCompanyPointCommands } from "./company-point-commands";
import { newPointSchema, pointTargetSchema, updatePointSchema } from "./company-point-schemas";
import { successResult, type TurnActionResult } from "./turn-action-result";
import { turnActorOf } from "./turn-actor";
import { idSchema } from "./turn-schemas";

const commands = createCompanyPointCommands(companyPointRepository);

const UNIQUE = {
  company_points_code_uq: "Ya existe un punto con ese código.",
  company_points_punto_uq: "Ese punto ya tiene datos. Recarga la página.",
};

async function run(fn: (actor: ReturnType<typeof turnActorOf>) => Promise<string>): Promise<TurnActionResult> {
  try {
    const session = await requireCompanyPoints();
    const message = await fn(turnActorOf(session));
    revalidatePath("/enturnamientos/puntos");
    revalidatePath("/enturnamientos");
    return successResult(message);
  } catch (e) {
    return actionFailure(e, { label: "company points", expected: [TurnError], unique: UNIQUE });
  }
}

/** Creates an own point: code, name, address and Maps link. */
export async function createPointAction(input: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.createOwn(actor, newPointSchema.parse(input));
    return "Punto creado.";
  });
}

/** Saves the address and Maps link of a point (and the name of an own one). Blank values clear them. */
export async function updatePointAction(target: unknown, input: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    const { name, ...info } = updatePointSchema.parse(input);
    await commands.updateInfo(actor, pointTargetSchema.parse(target), info, name);
    return "Punto actualizado.";
  });
}

/** Deletes an own point that no request uses. */
export async function deletePointAction(id: unknown): Promise<TurnActionResult> {
  return run(async (actor) => {
    await commands.remove(actor, idSchema.parse(id));
    return "Punto borrado.";
  });
}
