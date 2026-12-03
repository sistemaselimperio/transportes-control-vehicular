/** Zod schemas for what the turn actions receive from the browser. */
import { z } from "zod";
import { dateField } from "@/modules/vehicles/application/vehicle-action-schemas";
import { MAX_DURATION_MINUTES } from "../domain/duration-estimate";
import { normalizeRemissionNumber, parseWeightKg } from "../domain/remission";
import { isTurnFilePath } from "../domain/turn-files";
import { NOT_FULFILLED_REASON_MAX } from "../domain/turn-status";
import { isTimeOfDay } from "../domain/turn-window";

export const PLACE_MAX = 500;
export const NOTES_MAX = 500;
export const MIN_DURATION_MINUTES = 5;

export const idSchema = z.number().int().positive();

const timeField = (label: string) =>
  z
    .string()
    .default("")
    .refine(isTimeOfDay, `${label}: ingresa una hora válida.`);

/** Optional "HH:mm": blank or missing means none (null); anything else must be a valid time. */
const optionalTimeField = (label: string) =>
  z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim())
    .refine((v) => v === "" || isTimeOfDay(v), `${label}: ingresa una hora válida.`)
    .transform((v) => (v === "" ? null : v));

/** The opening and closing wall-clock times (Bogotá) of a jornada. */
export const windowTimesSchema = z.object({
  opensTime: timeField("La hora de apertura"),
  closesTime: timeField("La hora de cierre"),
});

export const createDaySchema = windowTimesSchema.extend({
  date: dateField("La fecha"),
});

const requiredText = (label: string, max: number) =>
  z
    .string()
    .default("")
    .transform((v) => v.trim())
    .pipe(z.string().min(1, `${label}: es obligatorio.`).max(max, `${label}: es demasiado largo.`));

/** Kilograms typed or read from the remission ("4,200.00"); a positive number up to 100 tons. */
const weightField = z
  .string()
  .default("")
  .transform((v, ctx) => {
    const kg = parseWeightKg(v);
    if (kg === null) ctx.addIssue({ code: "custom", message: "El peso: ingresa un peso en kilos válido (hasta 100 toneladas)." });
    return kg ?? 0;
  });

/** Blank means none; anything else is normalized ("cem - 320" is "CEM-320") or refused. */
const remissionField = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const text = (v ?? "").trim();
    if (text === "") return null;
    const number = normalizeRemissionNumber(text);
    if (number === null) ctx.addIssue({ code: "custom", message: "La remisión: el número no es válido." });
    return number;
  });

/** Optional note: blank or missing means none (null). */
const notesField = z
  .string()
  .optional()
  .transform((v) => (v ?? "").trim())
  .pipe(z.string().max(NOTES_MAX, "La observación: es demasiado larga."))
  .transform((v) => (v === "" ? null : v));

const requestFields = {
  destination: requiredText("El lugar", PLACE_MAX),
  weightKg: weightField,
  neededTime: optionalTimeField("La hora"),
  remissionNumber: remissionField,
  notes: notesField,
};

/** A new request. `filePath` is the remission already uploaded to storage (blank when typed by hand). */
export const enturnSchema = z.object({
  turnDayId: z.coerce.number().int().positive("La jornada no es válida."),
  ...requestFields,
  filePath: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v))
    .refine((v) => v === null || isTurnFilePath(v), "El archivo de la remisión no es válido."),
});

/** Editing the request: address, weight, hour, remission number and note. */
export const updateTurnSchema = z.object(requestFields);

/** The vehicle to assign (null goes back to pendiente) and, optionally, the minutes the trip is expected to take. */
export const assignSchema = z.object({
  vehicleId: idSchema.nullable(),
  durationMinutes: z.number().int().min(MIN_DURATION_MINUTES).max(MAX_DURATION_MINUTES).optional(),
});

export const notFulfilledSchema = z
  .string()
  .transform((v) => v.trim())
  .pipe(z.string().min(1, "Escribe el motivo.").max(NOT_FULFILLED_REASON_MAX, "El motivo es demasiado largo."));

/** The remission file the browser is about to upload straight to storage. */
export const uploadRequestSchema = z.object({
  mimeType: z.string().max(100),
  size: z.number().int().min(0),
});

export const pathListSchema = z.array(z.string().max(200)).max(10);
