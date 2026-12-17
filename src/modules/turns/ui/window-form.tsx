"use client";

import { useState } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { saveReceptionAction } from "../application/turn-actions";
import { hoursOf, type JornadaHours } from "../domain/jornada-hours";
import { earlyWindowRunsToday, isSunday } from "../domain/turn-calendar";
import type { JornadaWindows } from "../domain/turn-rules";
import { isTimeOfDay } from "../domain/turn-window";
import { FIELD } from "./turn-styles";
import {
  nextBlockLabel,
  receptionSummaryText,
  receptionTitle,
  todayBlockLabel,
} from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";

/**
 * What is received TODAY (Bogotá): the hours of the next working day's early window ("Para mañana") and, unless
 * today is a Sunday, today's same-day window ("Para hoy"), which can be switched off. A row that does not exist yet
 * starts from `defaultHours`. A live summary spells the choice out in plain words.
 */
export function WindowForm({
  today,
  todayDay,
  nextDay,
  defaultHours,
  onCancel,
}: {
  today: IsoDate;
  todayDay: JornadaWindows | null;
  nextDay: JornadaWindows | null;
  defaultHours: JornadaHours;
  onCancel?: () => void;
}) {
  const { run, pending } = useTurnAction();
  // Only a window that falls on today can be edited: on a Sunday there is neither (Monday's early window is Saturday's).
  const hasToday = !isSunday(today);
  const hasNext = earlyWindowRunsToday(today);
  const dayHours = todayDay ? hoursOf(todayDay) : defaultHours;
  const nextHours = nextDay ? hoursOf(nextDay) : defaultHours;
  const [dayEnabled, setDayEnabled] = useState(dayHours.dayWindowEnabled);
  const [earlyOpens, setEarlyOpens] = useState(nextHours.earlyOpensTime);
  const [earlyCloses, setEarlyCloses] = useState(nextHours.earlyClosesTime);
  const [opens, setOpens] = useState(dayHours.opensTime);
  const [closes, setCloses] = useState(dayHours.closesTime);
  const valid = [
    ...(hasNext ? [earlyOpens, earlyCloses] : []),
    ...(hasToday ? [opens, closes] : []),
  ].every(isTimeOfDay);
  const summary =
    valid && hasNext
      ? receptionSummaryText({
          today,
          nextEarly: { opens: earlyOpens, closes: earlyCloses },
          day: hasToday ? { enabled: dayEnabled, opens, closes } : null,
        })
      : null;

  if (!hasToday && !hasNext) {
    return (
      <div className="space-y-4">
        <p className="text-sm">Hoy domingo no se reciben pedidos.</p>
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4 md:h-9"
            onClick={onCancel}
          >
            Cerrar
          </Button>
        )}
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => saveReceptionAction(fd), onCancel);
      }}
    >
      {hasToday && (
        <input
          type="hidden"
          name="dayWindowEnabled"
          value={dayEnabled ? "true" : "false"}
        />
      )}

      <h3 className="text-base font-semibold">{receptionTitle(today)}</h3>

      {hasNext && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">
            {nextBlockLabel(today)}
          </legend>
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <Field label="Desde" htmlFor="turn-early-opens" required>
              <Input
                id="turn-early-opens"
                name="earlyOpensTime"
                type="time"
                className={FIELD}
                value={earlyOpens}
                onChange={(e) => setEarlyOpens(e.target.value)}
                required
              />
            </Field>
            <Field label="Hasta" htmlFor="turn-early-closes" required>
              <Input
                id="turn-early-closes"
                name="earlyClosesTime"
                type="time"
                className={FIELD}
                value={earlyCloses}
                onChange={(e) => setEarlyCloses(e.target.value)}
                required
              />
            </Field>
          </div>
        </fieldset>
      )}

      {hasToday && (
        <fieldset className="space-y-2">
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold md:min-h-9">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={dayEnabled}
              onChange={(e) => setDayEnabled(e.target.checked)}
            />
            {todayBlockLabel(today)}
          </label>
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <Field label="Desde" htmlFor="turn-opens" required>
              <Input
                id="turn-opens"
                name="opensTime"
                type="time"
                className={`${FIELD} ${dayEnabled ? "" : "opacity-50"}`}
                value={opens}
                onChange={(e) => setOpens(e.target.value)}
                required
                readOnly={!dayEnabled}
              />
            </Field>
            <Field label="Hasta" htmlFor="turn-closes" required>
              <Input
                id="turn-closes"
                name="closesTime"
                type="time"
                className={`${FIELD} ${dayEnabled ? "" : "opacity-50"}`}
                value={closes}
                onChange={(e) => setCloses(e.target.value)}
                required
                readOnly={!dayEnabled}
              />
            </Field>
          </div>
        </fieldset>
      )}

      {summary && (
        <div className="rounded-lg bg-muted p-3 text-sm" aria-live="polite">
          <p className="font-semibold">Resumen</p>
          <p className="text-muted-foreground">{summary}</p>
        </div>
      )}

      <div className="flex gap-2">
        <Button type="submit" className="h-11 px-4 md:h-9" disabled={pending}>
          {pending
            ? "Guardando…"
            : todayDay || nextDay
              ? "Guardar horario"
              : "Crear horario"}
        </Button>
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4 md:h-9"
            onClick={onCancel}
            disabled={pending}
          >
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
