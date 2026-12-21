import { daysBetween, type IsoDate } from "@/modules/shared/domain/dates";

/** A client whose last arrival is this many days old (or more) is flagged on the alerts tab. */
export const ALERT_THRESHOLD_DAYS = 13;

export interface ClientLastArrival {
  id: number;
  name: string;
  nit: string | null;
  /** Bogotá day of the client's most recent arrival (a fulfilled turn with a stop at one of its fincas); null when it has none. */
  lastArrivalDate: IsoDate | null;
}

export interface ClientAlert extends ClientLastArrival {
  lastArrivalDate: IsoDate;
  /** Whole days since the last arrival. */
  daysSince: number;
}

/**
 * Clients whose last arrival is `ALERT_THRESHOLD_DAYS` or more days before `today`, the most overdue
 * first. A client without arrivals is never alerted.
 */
export function computeClientAlerts(clients: readonly ClientLastArrival[], today: IsoDate): ClientAlert[] {
  const alerts: ClientAlert[] = [];
  for (const c of clients) {
    if (c.lastArrivalDate === null) continue;
    const daysSince = daysBetween(c.lastArrivalDate, today);
    if (daysSince >= ALERT_THRESHOLD_DAYS) alerts.push({ ...c, lastArrivalDate: c.lastArrivalDate, daysSince });
  }
  return alerts.sort((a, b) => b.daysSince - a.daysSince || a.name.localeCompare(b.name, "es"));
}
