"use server";

/**
 * Server actions of the documents page. Each one re-checks the `hasHumanResources` flag, parses its input
 * with zod and runs a command. Nothing here logs employee data: a failure reports only its message.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireHumanResources } from "@/lib/session";
import { actionFailure } from "@/modules/shared/application/action-failure";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import { HumanResourcesError } from "../domain/employee";
import { documentRepository, loadSharedSignature } from "../infrastructure/document-repository";
import { createDocumentCommands } from "./document-commands";
import type { DataResult } from "./document-results";
import { generatedDocumentSchema, shareKindSchema, templateSchema } from "./document-schemas";
import { idSchema } from "./hr-schemas";

const commands = createDocumentCommands({ ports: documentRepository });

const formValues = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));

function failure(e: unknown) {
  return actionFailure(e, { label: "human resources documents", expected: [HumanResourcesError] });
}

async function run(fn: () => Promise<string>): Promise<ActionResult> {
  try {
    await requireHumanResources();
    const message = await fn();
    revalidatePath("/recursos-humanos/documentos");
    return { ok: true, message };
  } catch (e) {
    return failure(e);
  }
}

/* -------------------------------- templates -------------------------------- */

export async function createTemplateAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.createTemplate(templateSchema.parse(formValues(fd)));
    return "Documento base creado.";
  });
}

export async function updateTemplateAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.updateTemplate(idSchema.parse(id), templateSchema.parse(formValues(fd)));
    return "Cambios guardados.";
  });
}

export async function deleteTemplateAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteTemplate(idSchema.parse(id));
    return "Documento base eliminado.";
  });
}

/* -------------------------------- the history -------------------------------- */

/** Saves the text of a generated document. The history is informational: the screen ignores a failure. */
export async function saveGeneratedDocumentAction(input: { templateId: string; employeeId: string; content: string; kind?: string | null; data?: { input?: unknown; logoRef: string | null } | null }): Promise<ActionResult> {
  return run(async () => {
    const { data, ...rest } = generatedDocumentSchema.parse(input);
    await commands.saveGeneratedDocument({ ...rest, data: data ?? null });
    return "Documento guardado en el historial.";
  });
}

export async function deleteGeneratedDocumentAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteGeneratedDocument(idSchema.parse(id));
    return "Registro eliminado del historial.";
  });
}

/** Rewrites a liquidation of the history in place (the same row keeps its date; it gains who edited it and when). */
export async function updateGeneratedLiquidationAction(id: string, input: unknown): Promise<ActionResult> {
  try {
    const session = await requireHumanResources();
    await commands.updateGeneratedLiquidation(session.user.id, idSchema.parse(id), input);
    revalidatePath("/recursos-humanos/documentos");
    return { ok: true, message: "Liquidación actualizada en el historial." };
  } catch (e) {
    return failure(e);
  }
}

/* ------------------------------- signing links ------------------------------- */

const shareSchema = z.object({ employeeId: z.uuid(), kind: shareKindSchema, input: z.unknown() });

/** Shares a document for the worker to sign; hands back the token of the link. */
export async function shareDocumentAction(raw: { employeeId: string; kind: string; input: unknown }): Promise<DataResult<{ token: string }>> {
  try {
    const session = await requireHumanResources();
    const { employeeId, kind, input } = shareSchema.parse(raw);
    const { token } = await commands.shareDocument(session.user.id, { employeeId, kind, input });
    revalidatePath("/recursos-humanos/documentos");
    return { ok: true, value: { token } };
  } catch (e) {
    return failure(e);
  }
}

export async function updateSharedLiquidationAction(id: string, input: unknown): Promise<ActionResult> {
  return run(async () => {
    await commands.updateSharedLiquidation(idSchema.parse(id), input);
    return "Liquidación actualizada. El link sigue siendo el mismo.";
  });
}

/** Another hour for an expired, unsigned link; the token (and so the link already sent) stays the same. */
export async function renewSharedDocumentAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.renewSharedDocument(idSchema.parse(id));
    return "Link renovado por 1 hora.";
  });
}

export async function deleteSharedDocumentAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteSharedDocument(idSchema.parse(id));
    return "Documento compartido eliminado.";
  });
}

/** The signature image of a signed link, read only when someone downloads its PDF. */
export async function getSharedSignatureAction(id: string): Promise<DataResult<{ firma: string | null }>> {
  try {
    await requireHumanResources();
    return { ok: true, value: { firma: await loadSharedSignature(idSchema.parse(id)) } };
  } catch (e) {
    return failure(e);
  }
}
