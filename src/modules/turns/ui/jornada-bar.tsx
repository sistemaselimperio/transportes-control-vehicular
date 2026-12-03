"use client";

import { Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { closeWindowNowAction } from "../application/turn-actions";
import type { TurnBoard } from "../domain/turn-board";
import { formatBogotaTime } from "../domain/turn-window";
import { TurnSheet } from "./turn-sheet";
import { BTN, FIELD } from "./turn-styles";
import { jornadaLabel } from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";
import { WindowBadge } from "./window-badge";
import { WindowForm } from "./window-form";

/** Date picker (with "Hoy") of the screen; changing it navigates to that day. */
export function DatePicker({ date, today }: { date: string; today: string }) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();

  function goTo(next: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
    startNavigation(() => router.push(next === today ? "/enturnamientos" : `/enturnamientos?fecha=${next}`));
  }

  return (
    <div className="flex items-end gap-2">
      <div className="space-y-1">
        <Label htmlFor="turn-date" className="text-xs text-muted-foreground">
          Fecha
        </Label>
        <Input id="turn-date" type="date" className={FIELD} value={date} disabled={navigating} onChange={(e) => goTo(e.target.value)} />
      </div>
      {date !== today && (
        <Button variant="outline" className={BTN} onClick={() => goTo(today)} disabled={navigating}>
          Hoy
        </Button>
      )}
    </div>
  );
}

/**
 * Compact jornada bar of the admin: the date, the state of the window and one button that opens the
 * hours dialog (edit hours and close now, or create the jornada when the date has none).
 */
export function JornadaBar({ date, today, board, defaultTimes }: { date: string; today: string; board: TurnBoard; defaultTimes: { opensTime: string; closesTime: string } }) {
  const [open, setOpen] = useState(false);
  const closeNow = useTurnAction();
  const { day, status } = board;
  const close = () => setOpen(false);

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-2xl border bg-card p-3">
      <DatePicker date={date} today={today} />
      <div className="flex min-h-11 items-center md:min-h-9">
        <WindowBadge status={status} label={jornadaLabel(status, day)} />
      </div>
      <Button variant="outline" className={BTN} onClick={() => setOpen(true)}>
        <Clock aria-hidden />
        {day ? "Horario" : "Crear jornada"}
      </Button>

      <TurnSheet
        open={open}
        onOpenChange={setOpen}
        variant="dialog"
        title={day ? "Horario de la jornada" : "Crear jornada"}
        description={day ? undefined : "Define el horario en el que las enturnadoras pueden hacer solicitudes."}
      >
        <div className="space-y-4">
          {day ? (
            <WindowForm key={`${day.opensAt.getTime()}-${day.closesAt.getTime()}`} date={day.date} dayId={day.id} opensTime={formatBogotaTime(day.opensAt)} closesTime={formatBogotaTime(day.closesAt)} onCancel={close} />
          ) : (
            <WindowForm date={date} opensTime={defaultTimes.opensTime} closesTime={defaultTimes.closesTime} onCancel={close} />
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
