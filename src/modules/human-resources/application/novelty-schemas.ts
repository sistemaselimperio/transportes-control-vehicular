/** Zod schemas that parse the raw form values (strings) of the novelty forms: incapacities, leaves, licenses, vacations, entitlements and base days. */
import { z } from "zod";
import { dateField, textField } from "@/modules/vehicles/application/vehicle-action-schemas";
import {
  INCAPACITY_TYPES,
  LEAVE_TYPES,
  LICENSE_TYPES,
  type IncapacityValues,
  type LeaveValues,
  type LicenseValues,
  type VacationValues,
} from "../domain/novelty";
import { isPeriodKey } from "../domain/payroll";

const RANGE_ERROR = "La fecha final no puede ser anterior a la inicial.";

const checkbox = z
  .string()
  .default("")
  .transform((v) => v === "on" || v === "true");

/** Adds the "end is not before start" rule to an object with `startDate` and `endDate`. */
function validRange(v: { startDate: string; endDate: string }, ctx: z.RefinementCtx) {
  if (v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: RANGE_ERROR });
}

/** A number of days in halves ("0.5", "1,5"); null when `blank`, a message otherwise. */
function halfDays(text: string, max: number): number | "invalid" | "blank" {
  const raw = text.trim().replace(",", ".");
  if (raw === "") return "blank";
  if (!/^\d+(\.\d+)?$/.test(raw)) return "invalid";
  const n = Number(raw);
  return n <= max && Number.isInteger(n * 2) ? n : "invalid";
}

export const incapacitySchema = z
  .object({
    type: z.enum(INCAPACITY_TYPES, "Elige el tipo de incapacidad."),
    startDate: dateField("La fecha de inicio"),
    endDate: dateField("La fecha final"),
    notes: textField,
    removeCertificate: checkbox,
  })
  .superRefine(validRange)
  .transform((v): IncapacityValues & { removeCertificate: boolean } => v);

export const leaveSchema = z
  .object({
    type: z.enum(LEAVE_TYPES, "Elige el tipo de permiso."),
    startDate: dateField("La fecha de inicio"),
    endDate: dateField("La fecha final"),
    days: z.string().default(""),
    reason: z
      .string()
      .default("")
      .transform((v) => v.trim())
      .refine((v) => v !== "", "El motivo es obligatorio."),
    notes: textField,
  })
  .superRefine(validRange)
  .transform((v, ctx): LeaveValues => {
    const days = halfDays(v.days, 999);
    if (days === "invalid" || days === 0) ctx.addIssue({ code: "custom", path: ["days"], message: "Los días a descontar deben ser un número positivo en múltiplos de 0.5." });
    return { ...v, days: typeof days === "number" ? days : null };
  });

export const licenseSchema = z
  .object({
    type: z.enum(LICENSE_TYPES, "Elige el tipo de licencia."),
    startDate: dateField("La fecha de inicio"),
    endDate: dateField("La fecha final"),
    reason: z
      .string()
      .default("")
      .transform((v) => v.trim())
      .refine((v) => v !== "", "El motivo es obligatorio."),
    notes: textField,
  })
  .superRefine(validRange)
  .transform((v): LicenseValues => v);

export const vacationSchema = z
  .object({
    startDate: dateField("La fecha de inicio"),
    endDate: dateField("La fecha de fin"),
    destination: textField,
    notes: textField,
    confirmExcess: checkbox,
  })
  .superRefine(validRange)
  .transform((v): VacationValues => v);

export const entitlementSchema = z
  .object({
    year: z
      .string()
      .default("")
      .refine((v) => /^\d{4}$/.test(v.trim()) && Number(v) >= 2000 && Number(v) < 2100, "Elige un año válido."),
    days: z.string().default(""),
  })
  .transform((v, ctx) => {
    const days = halfDays(v.days, 999);
    if (days === "invalid") ctx.addIssue({ code: "custom", path: ["days"], message: "Los días de derecho deben ser un número de 0 a 999 en múltiplos de 0.5." });
    return { year: Number(v.year), days: typeof days === "number" ? days : 0 };
  });

export const payrollBaseSchema = z
  .object({
    periodKey: z
      .string()
      .default("")
      .refine(isPeriodKey, "La quincena no es válida."),
    baseDays: z.string().default(""),
  })
  .transform((v, ctx) => {
    const days = halfDays(v.baseDays, 31);
    if (days === "invalid") ctx.addIssue({ code: "custom", path: ["baseDays"], message: "Los días base deben ser de 0 a 31, en múltiplos de 0.5." });
    // Blank restores the automatic value.
    return { periodKey: v.periodKey, baseDays: typeof days === "number" ? days : null };
  });

/** The years the legacy app accepted when loading holidays. */
export const holidayYearSchema = z
  .number()
  .int()
  .refine((y) => y > 2000 && y < 2100, "Elige un año válido.");
