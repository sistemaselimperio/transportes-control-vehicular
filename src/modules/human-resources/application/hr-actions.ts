"use server";

/**
 * Server actions of human resources. Each one re-checks the `hasHumanResources` flag, parses its input
 * with zod and runs a command. Employee data is never logged: a failure reports only its message.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireHumanResources } from "@/lib/session";
import { actionFailure } from "@/modules/shared/application/action-failure";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import { HumanResourcesError } from "../domain/employee";
import { parseEmployeeSheets, type ParseResult } from "../domain/employee-import";
import { readEmployeeWorkbook } from "../infrastructure/employee-xlsx-reader";
import { humanResourcesRepository } from "../infrastructure/hr-repository";
import { createHumanResourcesCommands, type ImportPreview } from "./hr-commands";
import { employeeSchema, idSchema, terminationSchema } from "./hr-schemas";

const commands = createHumanResourcesCommands(humanResourcesRepository);

const UNIQUE = {
  employees_cedula_unique: "Ya existe un empleado con ese número de documento.",
};

const formValues = (fd: FormData) => Object.fromEntries(fd.entries());

async function run(fn: (userId: string) => Promise<string>): Promise<ActionResult> {
  try {
    const session = await requireHumanResources();
    const message = await fn(session.user.id);
    // The reads are uncached: refresh every screen of the section.
    revalidatePath("/recursos-humanos", "layout");
    return { ok: true, message };
  } catch (e) {
    return actionFailure(e, { label: "human resources", expected: [HumanResourcesError], unique: UNIQUE });
  }
}

/** Creates an employee and opens its file; the redirect must run outside the try/catch of `run`. */
export async function createEmployeeAction(fd: FormData): Promise<ActionResult> {
  let createdId: string | undefined;
  const result = await run(async () => {
    createdId = (await commands.createEmployee(employeeSchema.parse(formValues(fd)))).id;
    return "Empleado creado.";
  });
  if (result.ok && createdId !== undefined) redirect(`/recursos-humanos/empleados/${createdId}`);
  return result;
}

export async function updateEmployeeAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.updateEmployee(idSchema.parse(id), employeeSchema.parse(formValues(fd)));
    return "Cambios guardados.";
  });
}

export async function registerTerminationAction(employeeId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.registerTermination(idSchema.parse(employeeId), terminationSchema.parse(formValues(fd)));
    return "Retiro registrado.";
  });
}

/* ------------------------------ Excel import ------------------------------ */

// The server actions accept bodies up to 4.5 MB (next.config.ts), so the file limit sits below it.
const MAX_FILE_BYTES = 4 * 1024 * 1024;

/** The uploaded workbook of the form, validated and read. */
async function readUpload(fd: FormData): Promise<{ fileName: string; parsed: ParseResult }> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new HumanResourcesError("Elige un archivo Excel de empleados.");
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw new HumanResourcesError("Solo se aceptan archivos .xlsx.");
  if (file.size > MAX_FILE_BYTES) throw new HumanResourcesError("El archivo supera el límite de 4 MB.");
  let sheets;
  try {
    sheets = await readEmployeeWorkbook(await file.arrayBuffer());
  } catch {
    throw new HumanResourcesError("No se pudo leer el archivo. Verifica que sea un Excel válido.");
  }
  const parsed = parseEmployeeSheets(sheets);
  if (parsed.rows.length === 0) throw new HumanResourcesError("No se encontraron filas con la columna Cédula.");
  return { fileName: file.name, parsed };
}

export type ImportPreviewResult = { ok: true; preview: ImportPreview } | { ok: false; error: string };

/** Reads the file and says what would be imported; writes nothing. */
export async function previewEmployeeImportAction(fd: FormData): Promise<ImportPreviewResult> {
  try {
    await requireHumanResources();
    const { parsed } = await readUpload(fd);
    return { ok: true, preview: await commands.previewImport(parsed) };
  } catch (e) {
    const failure = actionFailure(e, { label: "human resources import preview", expected: [HumanResourcesError] });
    return { ok: false, error: failure.error };
  }
}

/** Reads the file again (it never trusts the preview) and saves it in one transaction. */
export async function confirmEmployeeImportAction(fd: FormData): Promise<ActionResult> {
  return run(async (userId) => {
    const { fileName, parsed } = await readUpload(fd);
    const { created, updated, errors } = await commands.confirmImport({ userId }, fileName, parsed);
    const base = `Importación completa: ${created} nuevos, ${updated} actualizados`;
    return errors > 0 ? `${base}; ${errors === 1 ? "1 advertencia" : `${errors} advertencias`}.` : `${base}.`;
  });
}
