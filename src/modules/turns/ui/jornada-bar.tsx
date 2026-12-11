"use client";

import { Clock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { closeWindowNowAction } from "../application/turn-actions";
import type { TurnBoard } from "../domain/turn-board";
import { isMultiDay, type TurnRange } from "../domain/turn-range";
import { hoursOf, type JornadaHours } from "../domain/jornada-hours";
import { RangePicker } from "./range-picker";
import { TurnSheet } from "./turn-sheet";
import { BTN } from "./turn-styles";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { JornadaStatus } from "./jornada-status";
import { useTurnAction } from "./use-turn-action";
import { WindowForm } from "./window-form";

/**
 * Compact jornada bar of the admin: the date range, the state of the window and one button that opens the
 * hours dialog (edit hours and close now, or create the jornada when the date has none). The window is the
 * chosen day's, or today's when the range spans several days. `action` (the Enturnar button) sits at the end.
 */
export function JornadaBar({
  range,
  today,
  board,
  now,
  defaultHours,
  action,
}: {
  range: TurnRange;
  today: string;
  board: TurnBoard;
  now: Date;
  defaultHours: JornadaHours;
  action?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const closeNow = useTurnAction();
  const { day, status } = board;
  const close = () => setOpen(false);
  const multiDay = isMultiDay(range);
  const date = multiDay ? today : range.from;
  const dayLabel = date === today ? "Hoy" : formatShortDate(date);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border bg-card p-3">
      <RangePicker range={range} today={today} />
      <JornadaStatus day={day} now={now} dayLabel={dayLabel} className="border-l pl-4" />
      <Button variant="outline" className={BTN} onClick={() => setOpen(true)}>
        <Clock aria-hidden />
        {day ? "Horario" : "Crear jornada"}
      </Button>
      {action && <div className="ml-auto">{action}</div>}

      <TurnSheet
        open={open}
        onOpenChange={setOpen}
        variant="dialog"
        title={day ? (multiDay ? "Horario de la jornada de hoy" : "Horario de la jornada") : multiDay ? "Crear la jornada de hoy" : "Crear jornada"}
        description={day ? "Cada jornada tiene una ventana anticipada (el día hábil anterior) y una del día; la del día se puede desactivar." : "Define el horario en el que las enturnadoras pueden hacer solicitudes."}
      >
        <div className="space-y-4">
          {day ? (
            <WindowForm key={[day.opensAt, day.closesAt, day.earlyOpensAt, day.earlyClosesAt].map((d) => d.getTime()).join("-") + String(day.dayWindowEnabled)} date={day.date} dayId={day.id} hours={hoursOf(day)} onCancel={close} />
          ) : (
            <WindowForm date={date} hours={defaultHours} onCancel={close} />
          )}
          {day && status === "open" && (
            <div className="border-t pt-4">
              <Button variant="destructive" className={BTN} disabled={closeNow.pending} onClick={() => closeNow.run(() => closeWindowNowAction(day.id), close)}>
                Cerrar ahora
              </Button>
            </div>
          )}
        </div>
      </TurnSheet>
    </div>
  );
}
