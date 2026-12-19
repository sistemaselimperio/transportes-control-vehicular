/** Zod schemas for what the turn actions receive from the browser. */
import { z } from "zod";
import { MAX_DURATION_MINUTES } from "../domain/duration-estimate";
import { isUuid } from "../domain/company-point";
import { normalizeRemissionNumber, parseWeightKg } from "../domain/remission";
import { isTurnFilePath } from "../domain/turn-files";
import { MAX_STOPS } from "../domain/turn-stops";
import { NOT_FULFILLED_REASON_MAX } from "../domain/turn-status";
import { isTimeOfDay } from "../domain/turn-window";

export const PLACE_MAX = 500;
export const NOTES_MAX = 500;
export const MAPS_URL_MAX = 2000;
export const MIN_DURATION_MINUTES = 5;

export const idSchema = z.number().int().positive();

/** Optional "HH:mm": blank or missing means none (null); anything else must be a valid time. */
const optionalTimeField = (label: string) =>
  z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim())
    .refine((v) => v === "" || isTimeOfDay(v), `${label}: ingresa una hora válida.`)
    .transform((v) => (v === "" ? null : v));

/**
 * The reception schedule form (Bogotá wall-clock): the hours the NEXT working day's early window runs today
 * (`earlyOpensTime` / `earlyClosesTime`) and the hours of today's same-day window, which `dayWindowEnabled`
 * ("true" / "false") switches on or off. A pair the form does not send (a window that is not today's) is null.
 */
export const receptionSchema = z
  .object({
    earlyOpensTime: optionalTimeField("Para mañana, la hora «Desde»"),
    earlyClosesTime: optionalTimeField("Para mañana, la hora «Hasta»"),
    opensTime: optionalTimeField("Para hoy, la hora «Desde»"),
    closesTime: optionalTimeField("Para hoy, la hora «Hasta»"),
    dayWindowEnabled: z.enum(["true", "false"]).optional(),
  })
  .refine((v) => (v.earlyOpensTime === null) === (v.earlyClosesTime === null), "Para mañana: ingresa las horas «Desde» y «Hasta».")
  .refine((v) => v.dayWindowEnabled === undefined || (v.opensTime !== null && v.closesTime !== null), "Para hoy: ingresa las horas «Desde» y «Hasta».")
  .transform((v) => ({
    nextEarly: v.earlyOpensTime === null || v.earlyClosesTime === null ? null : { opensTime: v.earlyOpensTime, closesTime: v.earlyClosesTime },
    day:
      v.dayWindowEnabled === undefined || v.opensTime === null || v.closesTime === null
        ? null
        : { enabled: v.dayWindowEnabled === "true", opensTime: v.opensTime, closesTime: v.closesTime },
  }));

/** Optional text: blank or missing means none (null); too long is refused. */
const optionalText = (label: string, max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim())
    .pipe(z.string().max(max, `${label}: es demasiado largo.`))
    .transform((v) => (v === "" ? null : v));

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

/** What every request carries: the optional needed hour and note. */
const requestFields = {
  neededTime: optionalTimeField("La hora"),
  notes: notesField,
};

/** The remission file already uploaded to storage (blank when typed by hand). */
const filePathField = z
  .string()
  .nullish()
  .transform((v) => (v === undefined || v === null || v === "" ? null : v))
  .refine((v) => v === null || isTurnFilePath(v), "El archivo de la remisión no es válido.");

/**
 * One stop. The address may be blank here: a stop linked to a finca of the catalog has none, and the
 * command (which knows who asks) decides whether the address or the finca is required.
 */
const stopFields = {
  remissionNumber: remissionField,
  destination: optionalText("El lugar", PLACE_MAX),
  mapsUrl: optionalText("El enlace de Maps", MAPS_URL_MAX),
  weightKg: weightField,
  filePath: filePathField,
  clientLocationId: z.number().int().positive().nullish().transform((v) => v ?? null),
  /** A company point (`company_points.id`), or the uuid of an active public punto (its row is created on demand). */
  companyPointId: z.number().int().positive().nullish().transform((v) => v ?? null),
  puntoId: z
    .string()
    .nullish()
    .transform((v) => (v === undefined || v === null || v === "" ? null : v))
    .refine((v) => v === null || isUuid(v), "El punto no es válido."),
};

const stopSchema = z.object(stopFields);

/**
 * A stop of an edit: `id` is null for a new one; `cancelled` cancels it. Unlike a new stop, a missing
 * `filePath` means "keep the file it has"; blank or null removes it.
 */
const stopEditSchema = z.object({
  id: z.number().int().positive().nullish().transform((v) => v ?? null),
  cancelled: z.boolean().default(false),
  ...stopFields,
  filePath: z
    .string()
    .nullish()
    .transform((v) => (v === undefined ? undefined : v === null || v === "" ? null : v))
    .refine((v) => v === undefined || v === null || isTurnFilePath(v), "El archivo de la remisión no es válido."),
});

/** The day a request is for ("YYYY-MM-DD"): its jornada is found, or created on demand when the date is booked freely. */
const isoDateField = z.string().refine((v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d;
}, "La fecha no es válida.");

/** A new request: the date, the hour and note, and its stops in order. */
export const enturnSchema = z.object({
  date: isoDateField,
  ...requestFields,
  stops: z.array(stopSchema).min(1, "Agrega al menos una parada.").max(MAX_STOPS, `Una solicitud admite hasta ${MAX_STOPS} paradas.`),
});

/**
 * Editing the request: hour, note and every stop (existing ones with their id, new ones with none). The date is
 * optional: only an admin may send one different from the request's jornada (the command enforces it).
 */
export const updateTurnSchema = z.object({
  date: isoDateField.optional(),
  ...requestFields,
  // The cancelled stops the form still shows count here too, so the cap is above the active one.
  stops: z.array(stopEditSchema).max(MAX_STOPS * 3, "La solicitud tiene demasiadas paradas."),
});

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
