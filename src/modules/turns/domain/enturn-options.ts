/**
 * Which dates a user may enturn on ("¿Para cuándo?"). Today and the next working day keep the reception windows: they
 * are offered when the jornada exists and its window lets the user in. Any later date up to 30 days ahead (Sunday
 * skipped) is booked freely, at any hour, and its jornada is created on demand.
 */
import type { IsoDate } from "@/modules/shared/domain/dates";
import { bookingDateProblem, isBookableDate, isFreeBookingDate, nextWorkingDay } from "./turn-calendar";
import type { TurnDayRow } from "./turn-board";
import { creationOrigin, type TurnActor, type WindowOrigin } from "./turn-rules";

export interface EnturnOption {
  date: IsoDate;
  /** "next": the jornada after today (day before, anticipada); "today": the jornada of today. */
  kind: "next" | "today";
  origin: WindowOrigin;
}

const RANK = { next: 0, today: 1 } as const;

/**
 * The windowed options among the given jornadas (only today's and the next working day's count, those that exist):
 * an enturner gets those with an open window, an admin both. The next jornada comes first, then today. The default
 * date is the next working day when it is offered, else today; an admin looking at a date that can be enturned
 * on (and is not today) starts on it. With nothing offered it is the first freely booked date.
 */
export function enturnOptions(input: {
  actor: TurnActor;
  days: readonly TurnDayRow[];
  today: IsoDate;
  now: Date;
  controlDate: IsoDate;
}): { options: EnturnOption[]; defaultDate: IsoDate } {
  const { actor, today, now } = input;
  const nextDate = nextWorkingDay(today);
  const options: EnturnOption[] = [];
  for (const day of input.days) {
    const kind = day.date === nextDate ? "next" : day.date === today ? "today" : null;
    if (kind === null || options.some((o) => o.date === day.date)) continue;
    const origin = creationOrigin(actor, day, day.date, now);
    if (origin !== null && isBookableDate(day.date, today)) options.push({ date: day.date, kind, origin });
  }
  options.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  // Today on screen is the usual view: it must not beat the day-before option, which is the preferred one.
  const onScreen = actor.canAdmin && input.controlDate !== today && (options.some((o) => o.date === input.controlDate) || isFreeBookingDate(input.controlDate, today));
  return { options, defaultDate: onScreen ? input.controlDate : (options[0]?.date ?? nextWorkingDay(nextDate)) };
}

/** Whether a request can be made for `date` now, from the windowed options and the free-booking range; else why not. */
export function enturnDateAvailability(input: {
  date: IsoDate;
  today: IsoDate;
  options: readonly EnturnOption[];
}): { ok: true; origin: WindowOrigin } | { ok: false; message: string } {
  const { date, today } = input;
  const problem = bookingDateProblem(date, today);
  if (problem !== null) return { ok: false, message: problem };
  if (isFreeBookingDate(date, today)) return { ok: true, origin: "anticipada" };
  const option = input.options.find((o) => o.date === date);
  if (option) return { ok: true, origin: option.origin };
  return { ok: false, message: "Ese día no recibe pedidos en este momento." };
}
