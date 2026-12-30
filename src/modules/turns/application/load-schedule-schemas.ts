/** Zod schemas for what the loading schedule actions receive from the browser. */
import { z } from "zod";
import { LOAD_SUPPLIERS } from "@/modules/loads/domain/load-rules";
import { DESTINATIONS_MAX } from "../domain/load-schedule";
import { kgToTons, parseWeightKg } from "../domain/remission";

const isCalendarDay = (value: string): boolean => {
  const time = Date.parse(`${value}T00:00:00Z`);
  // Round-trip so "2026-02-31" is not silently read as March.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};

/** A trip as the form sends it; the weight is typed in kilograms and leaves in tons. */
export const scheduleInputSchema = z
  .object({
    date: z.string("Elige una fecha.").refine(isCalendarDay, "Elige una fecha."),
    vehicleId: z.coerce.number("Elige un vehículo.").int("Elige un vehículo.").positive("Elige un vehículo."),
    supplier: z.enum(LOAD_SUPPLIERS, "Elige un proveedor."),
    destinations: z
      .string("Escribe los destinos.")
      .trim()
      .min(1, "Escribe los destinos.")
      .max(DESTINATIONS_MAX, `Los destinos no pueden pasar de ${DESTINATIONS_MAX} caracteres.`),
    weightKg: z.string().default(""),
  })
  .transform(({ weightKg, ...rest }, ctx) => {
    const kg = parseWeightKg(weightKg);
    const weightTons = kg === null ? 0 : kgToTons(kg);
    if (weightTons <= 0) ctx.addIssue({ code: "custom", message: "El peso: ingresa un peso en kilos válido (hasta 100 toneladas)." });
    return { ...rest, weightTons };
  });

export type ScheduleInput = z.output<typeof scheduleInputSchema>;

/** The row a button acts on, with the version on screen: a newer one refuses the change. */
export const scheduleSeenSchema = z.object({ id: z.number().int().positive(), version: z.number().int().positive() });

export type ScheduleSeen = z.output<typeof scheduleSeenSchema>;
