/** The jornadas a user may enturn on right now ("¿Para cuándo?"), each with the window the request would be made in. */
import type { IsoDate } from "@/modules/shared/domain/dates";
import { nextWorkingDay } from "./turn-calendar";
import type { TurnDayRow } from "./turn-board";
import { creationOrigin, type TurnActor, type WindowOrigin } from "./turn-rules";

export interface EnturnOption {
  dayId: number;
  date: IsoDate;
  /** "next": the jornada after today (day before, anticipada); "today": the jornada of today; "other": any other date an admin looks at. */
  kind: "next" | "today" | "other";
  origin: WindowOrigin;
}

const RANK = { next: 0, today: 1, other: 2 } as const;

/**
 * The options among the given jornadas (the next one, today's and the one on screen, those that exist): an
 * enturner gets those with an open window, an admin all of them. The next jornada comes first, then today, then
 * any other by date. The default is the first option, or for an admin the one on screen when it is among them and is not today.
 */
export function enturnOptions(input: {
  actor: TurnActor;
  days: readonly TurnDayRow[];
  today: IsoDate;
  now: Date;
  controlDate: IsoDate;
}): { options: EnturnOption[]; defaultDayId: number | null } {
  const { actor, today, now } = input;
  const nextDate = nextWorkingDay(today);
  const options: EnturnOption[] = [];
  for (const day of input.days) {
    if (options.some((o) => o.dayId === day.id)) continue;
    const origin = creationOrigin(actor, day, day.date, now);
    if (origin === null) continue;
    options.push({ dayId: day.id, date: day.date, kind: day.date === nextDate ? "next" : day.date === today ? "today" : "other", origin });
  }
  options.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.date.localeCompare(b.date));
  // Today on screen is the usual view: it must not beat the day-before option, which is the preferred one.
  const onScreen = actor.canAdmin ? options.find((o) => o.date === input.controlDate && o.kind !== "today") : undefined;
  return { options, defaultDayId: (onScreen ?? options[0])?.dayId ?? null };
}
