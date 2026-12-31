import { after } from "next/server";
import { currentDay } from "@/lib/current-day";
import { requireTurnsAccess } from "@/lib/session";
import { refreshRestrictions } from "@/modules/turns/application/cargo-restriction-queries";
import { getTurnPage } from "@/modules/turns/application/turn-queries";
import { parseTurnsView, turnsViews } from "@/modules/turns/domain/turns-view";
import { resolveTurnRange } from "@/modules/turns/domain/turn-range";
import { TurnsView } from "@/modules/turns/ui/turns-view";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireTurnsAccess();
  const params = await searchParams;
  // Reading the day also opts the page into request time, so `now` below is the real clock.
  const today = await currentDay();
  const range = resolveTurnRange(params, today);
  const now = new Date();
  // At most one reading a day, whoever opens the page; it never delays it.
  after(refreshRestrictions);
  const { board, turns, vehicles, addresses, requiresClientLocation, requiresCompanyPoint, canManagePoints, clients, points, defaultHours, reception, enturnOptions, defaultEnturnDate, tomorrow, alerts, search, schedule, scheduleWarnings, mules, muleGroups, restrictions } = await getTurnPage(range, today, now, params);
  return <TurnsView range={range} today={today} now={now} board={board} turns={turns} vehicles={vehicles} addresses={addresses} requiresClientLocation={requiresClientLocation} requiresCompanyPoint={requiresCompanyPoint} canManagePoints={canManagePoints} clients={clients} points={points} defaultHours={defaultHours} reception={reception} enturnOptions={enturnOptions} defaultEnturnDate={defaultEnturnDate} tomorrow={tomorrow} alerts={alerts} search={search} schedule={schedule} scheduleWarnings={scheduleWarnings} mules={mules} muleGroups={muleGroups} restrictions={restrictions} initialView={parseTurnsView(params.vista, turnsViews({ alerts: alerts !== null, schedule: schedule !== null }))} />;
}
