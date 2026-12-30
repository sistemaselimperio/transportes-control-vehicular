/** Pure view logic of the "Programación" tab: status badges, row actions, warnings and pending counts. */
import type { LoadScheduleAccess } from "@/lib/permissions";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { canDeleteSchedule, canEditSchedule, capacityProblem, nextScheduleStatus, type ScheduleEvent, type ScheduleStatus } from "../domain/load-schedule";
import { kgToTons, parseWeightKg } from "../domain/remission";
import type { TurnRange } from "../domain/turn-range";
import type { StatusIconKey, StatusTone } from "./turn-view-model";

export interface ScheduleStatusMeta {
  label: string;
  tone: StatusTone;
  icon: StatusIconKey;
}

const META: Record<ScheduleStatus, ScheduleStatusMeta> = {
  por_confirmar: { label: "Por confirmar", tone: "warning", icon: "clock" },
  confirmado: { label: "Confirmado", tone: "info", icon: "truck" },
  en_camino: { label: "En camino", tone: "progress", icon: "route" },
  cumplido: { label: "Cumplido", tone: "success", icon: "check" },
  cancelado: { label: "Cancelado", tone: "muted", icon: "ban" },
};

export const scheduleStatusMeta = (status: ScheduleStatus): ScheduleStatusMeta => META[status];

export type ScheduleRowAction = ScheduleEvent | "confirmOther" | "edit" | "delete";

/** The one-tap step of a row and what its menu holds. */
export function rowActions(access: LoadScheduleAccess, status: ScheduleStatus): { primary: ScheduleRowAction | null; menu: ScheduleRowAction[] } {
  if (access === "proposer") {
    return { primary: canEditSchedule(access, status) ? "edit" : null, menu: canDeleteSchedule(access, status) ? ["delete"] : [] };
  }
  const primary = (["confirm", "depart", "arrive"] as const).find((event) => nextScheduleStatus(status, event)) ?? null;
  const menu: ScheduleRowAction[] = [];
  if (primary === "confirm") menu.push("confirmOther");
  if (canEditSchedule(access, status)) menu.push("edit");
  for (const event of ["undoDepart", "undoArrive", "cancel"] as const) if (nextScheduleStatus(status, event)) menu.push(event);
  return { primary, menu };
}

/** The red notice of a row that is waiting or confirmed on a vehicle that cannot carry it. */
export function capacityWarning(row: { status: ScheduleStatus; plate: string; weightTons: number; capacity: number | null }): string | null {
  return row.status === "por_confirmar" || row.status === "confirmado" ? capacityProblem(row.weightTons, row) : null;
}

/** The same notice while the form is filled in, from the kilograms typed so far. */
export function liveCapacityWarning(weightKg: string, vehicle: { plate: string; capacity: number | null } | undefined): string | null {
  const kg = parseWeightKg(weightKg);
  return vehicle && kg !== null ? capacityProblem(kgToTons(kg), vehicle) : null;
}

type PendingDates = ReadonlyArray<{ date: IsoDate; count: number }>;

export const pendingTotal = (pending: PendingDates): number => pending.reduce((sum, p) => sum + p.count, 0);

/** The dates with trips to confirm that the range on screen does not show. */
export const pendingOutside = (pending: PendingDates, range: TurnRange) => pending.filter((p) => p.date < range.from || p.date > range.to);

export const defaultScheduleDate = (range: TurnRange, today: IsoDate): IsoDate => (range.from > today ? range.from : today);
