import { CalendarDays } from "lucide-react";
import type { ReactNode } from "react";
import type { TurnView } from "../domain/turn-board";
import type { WindowStatus } from "../domain/turn-rules";
import { formatBogotaClock } from "../domain/turn-window";
import { TurnSummary } from "./turn-summary";
import { formatDayHeading } from "./turn-view-model";
import { WindowBadge } from "./window-badge";

/** The jornada of the day: date, window state and hours, the manager's controls (slot) and the count per status. */
export function DayHeader({
  date,
  status,
  opensAt,
  closesAt,
  turns,
  controls,
  children,
}: {
  date: string;
  status: WindowStatus;
  opensAt: Date;
  closesAt: Date;
  turns: readonly TurnView[];
  controls?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-label="Jornada" className="space-y-3 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="flex items-center gap-2 font-semibold capitalize">
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
          {formatDayHeading(date)}
        </h2>
        <WindowBadge status={status} />
        <p className="num text-sm">
          Abre {formatBogotaClock(opensAt)} · Cierra {formatBogotaClock(closesAt)}
        </p>
        {controls && <div className="flex flex-wrap gap-2 sm:ml-auto">{controls}</div>}
      </div>
      {children}
      <TurnSummary turns={turns} />
    </section>
  );
}
