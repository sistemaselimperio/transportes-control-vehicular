"use server";

/**
 * Server actions of the employee novelties. Each one re-checks the `hasHumanResources` flag, parses
 * its input with zod and runs a command. Employee data is never logged: a failure reports only its message.
 */
import { revalidatePath } from "next/cache";
import { requireHumanResources } from "@/lib/session";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import { actionFailure } from "@/modules/shared/application/action-failure";
import { todayInBogota } from "@/modules/shared/domain/dates";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import { HumanResourcesError } from "../domain/employee";
import { holidayFeed } from "../infrastructure/holiday-feed";
import { noveltyRepository } from "../infrastructure/novelty-repository";
import { idSchema } from "./hr-schemas";
import { createNoveltyCommands, type CertificateUpload } from "./novelty-commands";
import { entitlementSchema, holidayYearSchema, incapacitySchema, leaveSchema, licenseSchema, payrollBaseSchema, vacationSchema } from "./novelty-schemas";

const commands = createNoveltyCommands({ ports: noveltyRepository, storage: supabaseFileStorage, holidayFeed, today: () => todayInBogota(), now: () => new Date() });

const UNIQUE = {
  vacation_entitlements_employee_id_year_unique: "Ya existe un derecho de vacaciones para ese año.",
  payroll_periods_employee_id_period_key_unique: "Ya existe un ajuste para esa quincena.",
};

const formValues = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));

async function run(fn: () => Promise<string>): Promise<ActionResult> {
  try {
    await requireHumanResources();
    const message = await fn();
    // The reads are uncached: refresh every screen of the section.
    revalidatePath("/recursos-humanos", "layout");
    return { ok: true, message };
  } catch (e) {
    return actionFailure(e, { label: "human resources novelties", expected: [HumanResourcesError], unique: UNIQUE });
  }
}

/** The uploaded certificate of the form, if any. */
async function readCertificate(fd: FormData): Promise<CertificateUpload | null> {
  const file = fd.get("certificate");
  if (!(file instanceof File) || file.size === 0) return null;
  return { name: file.name, data: Buffer.from(await file.arrayBuffer()) };
}

const employeeOf = (fd: FormData) => idSchema.parse(fd.get("employeeId"));

const withWarning = (message: string, warning: string | null) => (warning ? `${message} ${warning}` : message);

/* ------------------------------- incapacities ------------------------------- */

export async function createIncapacityAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { removeCertificate: _unused, ...values } = incapacitySchema.parse(formValues(fd));
    void _unused;
    await commands.createIncapacity(employeeOf(fd), values, await readCertificate(fd));
    return "Incapacidad registrada.";
  });
}

export async function updateIncapacityAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { removeCertificate, ...values } = incapacitySchema.parse(formValues(fd));
    await commands.updateIncapacity(idSchema.parse(id), values, { file: await readCertificate(fd), removeCertificate });
    return "Cambios guardados.";
  });
}

export async function deleteIncapacityAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteIncapacity(idSchema.parse(id));
    return "Novedad eliminada.";
  });
}

/* ---------------------------------- leaves ---------------------------------- */

export async function createLeaveAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { warning } = await commands.createLeave(employeeOf(fd), leaveSchema.parse(formValues(fd)));
    return withWarning("Permiso registrado.", warning);
  });
}

export async function updateLeaveAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { warning } = await commands.updateLeave(idSchema.parse(id), leaveSchema.parse(formValues(fd)));
    return withWarning("Cambios guardados.", warning);
  });
}

export async function deleteLeaveAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteLeave(idSchema.parse(id));
    return "Novedad eliminada.";
  });
}

/* --------------------------------- licenses --------------------------------- */

export async function createLicenseAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.createLicense(employeeOf(fd), licenseSchema.parse(formValues(fd)));
    return "Licencia registrada.";
  });
}

export async function updateLicenseAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.updateLicense(idSchema.parse(id), licenseSchema.parse(formValues(fd)));
    return "Cambios guardados.";
  });
}

export async function deleteLicenseAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteLicense(idSchema.parse(id));
    return "Novedad eliminada.";
  });
}

/* --------------------------------- vacations -------------------------------- */

export async function createVacationAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.createVacation(employeeOf(fd), vacationSchema.parse(formValues(fd)));
    return "Vacaciones registradas.";
  });
}

export async function updateVacationAction(id: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await commands.updateVacation(idSchema.parse(id), vacationSchema.parse(formValues(fd)));
    return "Cambios guardados.";
  });
}

export async function deleteVacationAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await commands.deleteVacation(idSchema.parse(id));
    return "Novedad eliminada.";
  });
}

/* ------------------------- entitlements and base days ------------------------ */

/** Edits the stored entitlement of a past year (the current year is automatic). */
export async function setEntitlementAction(employeeId: string, year: number, days: string): Promise<ActionResult> {
  return run(async () => {
    await commands.setEntitlement(idSchema.parse(employeeId), entitlementSchema.parse({ year: String(year), days }));
    return "Días de vacaciones actualizados.";
  });
}

/** Recalculates the entitlement of the current year and stores it. */
export async function recalcEntitlementAction(employeeId: string): Promise<ActionResult> {
  return run(async () => {
    const entitled = await commands.recalcCurrentEntitlement(idSchema.parse(employeeId));
    return `Derecho recalculado: ${entitled} días (${todayInBogota().slice(0, 4)}).`;
  });
}

/** Overrides the base days of a quincena; blank restores the automatic value. */
export async function setPayrollBaseAction(employeeId: string, periodKey: string, baseDays: string): Promise<ActionResult> {
  return run(async () => {
    const result = await commands.setPayrollBase(idSchema.parse(employeeId), payrollBaseSchema.parse({ periodKey, baseDays }));
    return result === "restored" ? "Días base restaurados al cálculo automático." : "Días base actualizados.";
  });
}

/* --------------------------------- holidays --------------------------------- */

/**
 * Loads the Colombian holidays of a year from the public service and saves them. If the service
 * fails, an error is returned and nothing is written (no offline dates are invented).
 */
export async function syncHolidaysAction(year: number): Promise<ActionResult> {
  return run(async () => {
    const saved = await commands.syncHolidays(holidayYearSchema.parse(year));
    return `Festivos de ${year} cargados (${saved}).`;
  });
}
