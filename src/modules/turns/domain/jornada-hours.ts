/**
 * The hours of a jornada as wall-clock "HH:mm" (Bogotá) and how they become the two windows: the "anticipada" one
 * on the previous working day and the "del día" one on the jornada's own date. A new jornada copies the last one's.
 */
import type { IsoDate } from "@/modules/shared/domain/dates";
import { previousWorkingDay } from "./turn-calendar";
import type { JornadaWindows } from "./turn-rules";
import { bogotaInstant, formatBogotaTime } from "./turn-window";

export interface JornadaHours {
  earlyOpensTime: string;
  earlyClosesTime: string;
  opensTime: string;
  closesTime: string;
  dayWindowEnabled: boolean;
}

/** What the very first jornada starts from. */
export const DEFAULT_HOURS: JornadaHours = {
  earlyOpensTime: "07:00",
  earlyClosesTime: "17:00",
  opensTime: "06:00",
  closesTime: "18:00",
  dayWindowEnabled: true,
};

/** The two windows of the jornada of `date` for those hours. */
export function windowsFromHours(date: IsoDate, hours: JornadaHours): JornadaWindows {
  const earlyDate = previousWorkingDay(date);
  return {
    earlyOpensAt: bogotaInstant(earlyDate, hours.earlyOpensTime),
    earlyClosesAt: bogotaInstant(earlyDate, hours.earlyClosesTime),
    opensAt: bogotaInstant(date, hours.opensTime),
    closesAt: bogotaInstant(date, hours.closesTime),
    dayWindowEnabled: hours.dayWindowEnabled,
  };
}

/** The hours a new jornada starts from: the last jornada's, or the defaults when there is none. */
export function hoursOf(last: JornadaWindows | null): JornadaHours {
  if (!last) return DEFAULT_HOURS;
  return {
    earlyOpensTime: formatBogotaTime(last.earlyOpensAt),
    earlyClosesTime: formatBogotaTime(last.earlyClosesAt),
    opensTime: formatBogotaTime(last.opensAt),
    closesTime: formatBogotaTime(last.closesAt),
    dayWindowEnabled: last.dayWindowEnabled,
  };
}
