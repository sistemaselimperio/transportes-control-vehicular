/** Zod schemas of the EFK sync body (JSON from the SysCafé agent) and of the manual reconciliation actions. */
import { z } from "zod";
import { normalizeNit } from "../domain/nit";

/** The most headers one request may carry. */
export const MAX_EFKS_PER_REQUEST = 500;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i;

/** A real calendar day: "2026-02-31" is refused. */
const isoDay = z.string().refine((v) => {
  const m = ISO_DAY.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}, "Fecha no válida (YYYY-MM-DD).");

/** An instant; one written without an offset is SysCafé local time, Bogotá (UTC-5). */
const recordedAt = z
  .string()
  .refine((v) => ISO_DATE_TIME.test(v), "Fecha y hora no válidas (ISO 8601).")
  .transform((v) => {
    const iso = v.replace(" ", "T");
    return new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}-05:00`);
  })
  .refine((d) => !Number.isNaN(d.getTime()), "Fecha y hora no válidas (ISO 8601).");

const efkItem = z.object({
  /** As SysCafé numbers it ("0000003659"); the app stores it without the leading zeros. */
  number: z.string().trim().regex(/^\d{1,20}$/, "Número de EFK no válido."),
  date: isoDay,
  nit: z
    .string()
    .trim()
    .max(30)
    .refine((v) => normalizeNit(v) !== "", "NIT no válido."),
  value: z.number().int().min(0).max(2_000_000_000),
  detail: z.string().trim().max(1000),
  annulled: z.boolean(),
  recordedAt: recordedAt.nullish().transform((v) => v ?? null),
});

export const efkSyncBodySchema = z.object({
  efks: z.array(efkItem).max(MAX_EFKS_PER_REQUEST),
});

export type EfkSyncBody = z.infer<typeof efkSyncBodySchema>;

const positiveId = z.number().int().positive();

/** Assign one EFK (by number) to some of the user's expenses. */
export const assignEfkSchema = z.object({
  number: z.string().trim().regex(/^\d{1,20}$/, "Número de EFK no válido."),
  expenseIds: z.array(positiveId).min(1, "Elige al menos un gasto.").max(50),
});

export type AssignEfkInput = z.infer<typeof assignEfkSchema>;

export const unlinkEfkSchema = positiveId;
