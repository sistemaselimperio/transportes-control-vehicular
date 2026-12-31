/** Reads of the mule allotment. Everyone who opens the page may see it; a failure never breaks the page. */
import { loadHolidays } from "@/modules/human-resources/infrastructure/novelty-repository";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { addDays, buildMuleWeek, type Mule, type MuleDay, type MuleGroup } from "../domain/mule-allotment";
import { loadMuleChanges, loadMuleEntries, loadMuleGroupsOn, loadMuleNotes, loadMules } from "../infrastructure/mule-allotment-repository";

export type MuleData = { canEdit: boolean; monday: IsoDate } & ({ ok: true; days: MuleDay[]; mules: Mule[]; holidaysFailed: boolean } | { ok: false });

/** The holidays are informative: without them the week still loads and says so. */
async function holidaysOrNull() {
  try {
    return await loadHolidays();
  } catch (e) {
    console.error("the holidays could not be read", e);
    return null;
  }
}

export async function loadMuleData(canEdit: boolean, monday: IsoDate, today: IsoDate): Promise<MuleData> {
  try {
    const sunday = addDays(monday, 6);
    const [entries, mules, notes, changes, holidays] = await Promise.all([
      loadMuleEntries(monday, sunday),
      loadMules(),
      loadMuleNotes(monday, sunday),
      loadMuleChanges(monday, sunday),
      holidaysOrNull(),
    ]);
    const days = buildMuleWeek({ monday, today, mules, entries, notes, changes, holidays: holidays ?? [] });
    return { canEdit, monday, ok: true, days, mules, holidaysFailed: holidays === null };
  } catch (e) {
    console.error("the mule allotment could not be read", e);
    return { canEdit, monday, ok: false };
  }
}

/** The groups behind the notices of the assign panel and the schedule; none when they cannot be read. */
export async function loadMuleGroups(dates: readonly IsoDate[]): Promise<Record<string, MuleGroup>> {
  try {
    return await loadMuleGroupsOn([...new Set(dates)]);
  } catch (e) {
    console.error("the mule groups could not be read", e);
    return {};
  }
}
