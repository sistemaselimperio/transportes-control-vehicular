"use server";

/**
 * Server actions of the HR settings. Each one re-checks the `hasHumanResources` flag, parses its input
 * with zod and runs a command. Logos are checked by their bytes in the command.
 */
import { revalidatePath } from "next/cache";
import { requireHumanResources } from "@/lib/session";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import { actionFailure } from "@/modules/shared/application/action-failure";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import { HumanResourcesError } from "../domain/employee";
import { settingsRepository } from "../infrastructure/settings-repository";
import { idSchema } from "./hr-schemas";
import { createSettingsCommands, type LogoUpload } from "./settings-commands";
import { companySchema, holidayDateSchema, localHolidaySchema } from "./settings-schemas";

const commands = createSettingsCommands({ ports: settingsRepository, storage: supabaseFileStorage, now: () => new Date() });

const UNIQUE = {
  companies_name_unique: "Ya existe una empresa con ese nombre.",
};

const formValues = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));

async function run(fn: () => Promise<string>): Promise<ActionResult> {
  try {
    await requireHumanResources();
    const message = await fn();
    // The reads are uncached: refresh every screen of the section (the logos and companies feed the employee forms too).
    revalidatePath("/recursos-humanos", "layout");
    return { ok: true, message };
  } catch (e) {
    return actionFailure(e, { label: "human resources settings", expected: [HumanResourcesError], unique: UNIQUE });
  }
}

/** The uploaded logo of the form. */
async function readLogo(fd: FormData): Promise<LogoUpload> {
  const file = fd.get("logo");
  if (!(file instanceof File) || file.size === 0) throw new HumanResourcesError("Elige un archivo PNG, JPG o PDF.");
  return { name: file.name, data: Buffer.from(await file.arrayBuffer()) };
}

/* -------------------------------- companies -------------------------------- */

export async function createCompanyAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.createCompany(companySchema.parse(formValues(fd)));
    return "Empresa creada.";
  });
}

export async function updateCompanyAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.updateCompany(idSchema.parse(id), companySchema.parse(formValues(fd)));
    return "Cambios guardados.";
  });
}

export async function deleteCompanyAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteCompany(idSchema.parse(id));
    return "Empresa eliminada.";
  });
}

export async function setCompanyLogoAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.setCompanyLogo(idSchema.parse(id), await readLogo(fd));
    return "Logo subido.";
  });
}

export async function removeCompanyLogoAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.removeCompanyLogo(idSchema.parse(id));
    return "Logo eliminado.";
  });
}

/* ------------------------------- islero logo ------------------------------- */

export async function setIsleroLogoAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.setIsleroLogo(await readLogo(fd));
    return "Logo islero estación de servicio subido.";
  });
}

export async function removeIsleroLogoAction(): Promise<ActionResult> {
  return run(async () => {
    await commands.removeIsleroLogo();
    return "Logo eliminado.";
  });
}

/* ------------------------------ local holidays ----------------------------- */

export async function addLocalHolidayAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.addLocalHoliday(localHolidaySchema.parse(formValues(fd)));
    return "Festivo local agregado.";
  });
}

export async function deleteLocalHolidayAction(date: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteLocalHoliday(holidayDateSchema.parse(date));
    return "Festivo local eliminado.";
  });
}
