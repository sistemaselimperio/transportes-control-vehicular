"use client";

import { Clock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { closeReceptionNowAction } from "../application/turn-actions";
import type { JornadaHours } from "../domain/jornada-hours";
import type { TurnRange } from "../domain/turn-range";
import type { JornadaWindows } from "../domain/turn-rules";
import { JornadaStatus } from "./jornada-status";
import { RangePicker } from "./range-picker";
import { TurnSheet } from "./turn-sheet";
import { BTN } from "./turn-styles";
import { receptionSummary } from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";
import { WindowForm } from "./window-form";

/**
 * Compact bar of the admin: the date range, what is received TODAY (the next working day's early window and
 * today's same-day one, whatever date the range shows) and one button that opens the schedule dialog. `action`
 * (the Enturnar button) sits at the end.
 */
export function JornadaBar({
  range,
  today,
  now,
  todayDay,
  nextDay,
  defaultHours,
  action,
}: {
  range: TurnRange;
  today: string;
  now: Date;
  /** Today's jornada; null when it does not exist (a Sunday, or none created yet). */
  todayDay: (JornadaWindows & { id: number }) | null;
  /** The next working day's jornada; null when it does not exist. */
  nextDay: (JornadaWindows & { id: number }) | null;
  defaultHours: JornadaHours;
  action?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const closeNow = useTurnAction();
  const close = () => setOpen(false);
  const summary = receptionSummary({ today, todayDay, nextDay, now });
  const defined = todayDay !== null || nextDay !== null;
  const formKey = [todayDay, nextDay]
    .map((d) => (d ? [d.opensAt, d.closesAt, d.earlyOpensAt, d.earlyClosesAt].map((t) => t.getTime()).join("-") + String(d.dayWindowEnabled) : "none"))
    .join("|");

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border bg-card p-3">
      <RangePicker range={range} today={today} />
      <JornadaStatus summary={summary} className="border-l pl-4" />
      <Button variant="outline" className={BTN} onClick={() => setOpen(true)}>
        <Clock aria-hidden />
        {defined ? "Horario" : "Definir horario"}
      </Button>
      {action && <div className="ml-auto">{action}</div>}

      <TurnSheet
        open={open}
        onOpenChange={setOpen}
        variant="dialog"
        title={defined ? "Horario de pedidos de hoy" : "Definir horario de pedidos"}
        description="Elija en qué horas las enturnadoras pueden pedir carro."
      >
        <div className="space-y-4">
          <WindowForm key={formKey} today={today} todayDay={todayDay} nextDay={nextDay} defaultHours={defaultHours} onCancel={close} />
          {summary.tone === "open" && (
            <div className="border-t pt-4">
              <Button variant="destructive" className={BTN} disabled={closeNow.pending} onClick={() => closeNow.run(() => closeReceptionNowAction(), close)}>
                Dejar de recibir pedidos ahora
              </Button>
            </div>
          )}
        </div>
      </TurnSheet>
    </div>
  );
}
