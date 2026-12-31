/** Zod schemas for what the mule allotment actions receive from the browser. */
import { z } from "zod";
import { daysBetween } from "@/modules/shared/domain/dates";
import { isCalendarDay, MAX_ASSIGN_DAYS, MULE_COMMENT_MAX, MULE_GROUPS, MULE_STATUSES } from "../domain/mule-allotment";

export const muleDateSchema = z.string("Elige una fecha.").refine(isCalendarDay, "Elige una fecha.");
export const muleGroupSchema = z.enum(MULE_GROUPS, "Elige un grupo.");
export const muleStatusSchema = z.enum(MULE_STATUSES);
export const muleVehicleIdSchema = z.coerce.number("Elige una mula.").int("Elige una mula.").positive("Elige una mula.");

export const assignMuleSchema = z
  .object({
    vehicleId: muleVehicleIdSchema,
    group: muleGroupSchema,
    from: muleDateSchema,
    to: muleDateSchema,
    decisions: z
      .array(z.object({ date: muleDateSchema, from: muleGroupSchema, action: z.enum(["move", "keep"]) }))
      .max(MAX_ASSIGN_DAYS)
      .default([]),
  })
  .superRefine(({ from, to }, ctx) => {
    if (to < from) ctx.addIssue({ code: "custom", message: "La fecha final no puede ser anterior a la inicial." });
    else if (daysBetween(from, to) >= MAX_ASSIGN_DAYS) ctx.addIssue({ code: "custom", message: `Asigna máximo ${MAX_ASSIGN_DAYS} días a la vez.` });
  });

export type AssignMuleInput = z.output<typeof assignMuleSchema>;

/** The day a button acts on, with the version on screen: a newer one refuses the change. */
export const muleSeenSchema = z.object({ id: z.number().int().positive(), version: z.number().int().positive() });

export type MuleSeen = z.output<typeof muleSeenSchema>;

/** A dropped plate: allot one day, change the group of one, or take it out. */
export const dropMuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("assign"), vehicleId: muleVehicleIdSchema, date: muleDateSchema, group: muleGroupSchema }),
  z.object({ kind: z.literal("move"), seen: muleSeenSchema, group: muleGroupSchema }),
  z.object({ kind: z.literal("remove"), seen: muleSeenSchema }),
]);

export type DropMuleInput = z.output<typeof dropMuleSchema>;

const rowId = z.number().int().positive();

/** What puts a drop back, as the drop answered it. */
export const undoMuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("added"), id: rowId, version: rowId }),
  z.object({ kind: z.literal("changed"), id: rowId, version: rowId, group: muleGroupSchema, status: muleStatusSchema }),
  z.object({ kind: z.literal("removed"), date: muleDateSchema, vehicleId: rowId.nullable(), plate: z.string().min(1).max(20), group: muleGroupSchema, status: muleStatusSchema, comment: z.string().max(MULE_COMMENT_MAX).default("") }),
]);

export type MuleUndo = z.output<typeof undoMuleSchema>;
