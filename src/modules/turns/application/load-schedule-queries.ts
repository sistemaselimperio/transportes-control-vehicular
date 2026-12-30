/** Reads of the loading schedule. The caller has already decided who may see it; a failure never breaks the page. */
import type { LoadScheduleAccess } from "@/lib/permissions";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { scheduleWarnings } from "../domain/load-schedule";
import type { TurnRange } from "../domain/turn-range";
import { loadCommittedTrips, loadPendingByDate, loadScheduleRows, loadScheduleVehicles } from "../infrastructure/load-schedule-repository";

export type ScheduleRow = Awaited<ReturnType<typeof loadScheduleRows>>[number];
export type ScheduleVehicleOption = Awaited<ReturnType<typeof loadScheduleVehicles>>[number];

export type LoadScheduleData = { access: LoadScheduleAccess } & (
  | { ok: true; rows: ScheduleRow[]; vehicles: ScheduleVehicleOption[]; pending: Array<{ date: IsoDate; count: number }> }
  | { ok: false }
);

export async function loadScheduleData(access: LoadScheduleAccess, range: TurnRange, today: IsoDate): Promise<LoadScheduleData> {
  try {
    const [rows, vehicles, pending] = await Promise.all([loadScheduleRows(range.from, range.to), loadScheduleVehicles(), loadPendingByDate(today)]);
    return { access, ok: true, rows, vehicles, pending };
  } catch (e) {
    console.error("the loading schedule could not be read", e);
    return { access, ok: false };
  }
}

/** The assign panel's notices for the dates of the requests on screen; none when they cannot be read. */
export async function loadScheduleWarnings(dates: readonly IsoDate[]): Promise<Record<string, string>> {
  try {
    return scheduleWarnings(await loadCommittedTrips([...new Set(dates)]));
  } catch (e) {
    console.error("the scheduled loads could not be read", e);
    return {};
  }
}
