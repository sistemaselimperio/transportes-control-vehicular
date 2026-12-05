import { currentDay } from "@/lib/current-day";
import { requireTurnsAccess } from "@/lib/session";
import { getTurnPage } from "@/modules/turns/application/turn-queries";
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
  const { board, turns, vehicles, addresses, requiresClientLocation, clients, defaultTimes } = await getTurnPage(range, today, new Date());
  return <TurnsView range={range} today={today} board={board} turns={turns} vehicles={vehicles} addresses={addresses} requiresClientLocation={requiresClientLocation} clients={clients} defaultTimes={defaultTimes} />;
}
