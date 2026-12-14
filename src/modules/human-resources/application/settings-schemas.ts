/** Zod schemas that parse the raw form values of the settings screen: companies and local holidays. */
import { z } from "zod";
import { textField } from "@/modules/vehicles/application/vehicle-action-schemas";
import { normalizeNit, nitKey } from "../domain/company";

const trimmed = z
  .string()
  .default("")
  .transform((v) => v.trim());

const isRealDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const parsed = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
};

/** Optional text of the employer data: trimmed, blank = null. */
const employerField = textField.refine((v) => v === null || v.length <= 200, "Puede tener hasta 200 caracteres.");

export const companySchema = z.object({
  name: trimmed.refine((v) => v !== "", "El nombre de la empresa es obligatorio.").refine((v) => v.length <= 120, "El nombre puede tener hasta 120 caracteres."),
  nit: textField
    .transform((v) => (v === null ? null : normalizeNit(v)))
    .refine((v) => v === null || /^[\d.\-\s]{5,20}$/.test(v), "El NIT debe tener solo números, puntos y guion (ej: 900.123.456-7).")
    .refine((v) => v === null || nitKey(v).length >= 5, "El NIT debe tener al menos 5 dígitos."),
  /** Employer data the letters print (see `domain/employer-data.ts`). */
  legalRepresentative: employerField,
  address: employerField,
  city: employerField,
});

export type CompanyValues = z.infer<typeof companySchema>;

export const localHolidaySchema = z.object({
  date: trimmed.refine(isRealDate, "Indica la fecha del festivo local."),
  name: trimmed.refine((v) => v !== "", "Indica el nombre del festivo local.").refine((v) => v.length <= 120, "El nombre puede tener hasta 120 caracteres."),
});

export type LocalHolidayValues = z.infer<typeof localHolidaySchema>;

/** A holiday is addressed by its date. */
export const holidayDateSchema = z.string().refine(isRealDate, "Fecha no válida.");
