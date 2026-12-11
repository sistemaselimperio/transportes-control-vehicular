"use client";

import { useState } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { createDayAction, updateWindowAction } from "../application/turn-actions";
import type { JornadaHours } from "../domain/jornada-hours";
import { previousWorkingDay } from "../domain/turn-calendar";
import { FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

/**
 * The hours of both windows of a jornada (Bogotá): the anticipada one, on the previous working day, and the del
 * día one, which can be switched off. With `dayId` it edits that jornada (extend, close early, reopen); without
 * it, it creates the jornada of `date`.
 */
export function WindowForm({
  date,
  dayId,
  hours,
  onCancel,
}: {
  date: string;
  dayId?: number;
  hours: JornadaHours;
  onCancel?: () => void;
}) {
  const { run, pending } = useTurnAction();
  const editing = dayId !== undefined;
  const [dayEnabled, setDayEnabled] = useState(hours.dayWindowEnabled);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => (editing ? updateWindowAction(dayId, fd) : createDayAction(fd)), onCancel);
      }}
    >
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="dayWindowEnabled" value={dayEnabled ? "true" : "false"} />

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">
          Anticipada <span className="font-normal text-muted-foreground">· el día hábil anterior ({formatShortDate(previousWorkingDay(date))})</span>
        </legend>
        <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
          <Field label="Abre" htmlFor="turn-early-opens" required>
            <Input id="turn-early-opens" name="earlyOpensTime" type="time" className={FIELD} defaultValue={hours.earlyOpensTime} required />
          </Field>
          <Field label="Cierra" htmlFor="turn-early-closes" required>
            <Input id="turn-early-closes" name="earlyClosesTime" type="time" className={FIELD} defaultValue={hours.earlyClosesTime} required />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">
          Del día <span className="font-normal text-muted-foreground">· el mismo día de la jornada ({formatShortDate(date)})</span>
        </legend>
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-9">
          <input type="checkbox" className="size-4 accent-primary" checked={dayEnabled} onChange={(e) => setDayEnabled(e.target.checked)} />
          Ventana del día
        </label>
        <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
          <Field label="Abre" htmlFor="turn-opens" required>
            <Input id="turn-opens" name="opensTime" type="time" className={`${FIELD} ${dayEnabled ? "" : "opacity-50"}`} defaultValue={hours.opensTime} required readOnly={!dayEnabled} />
          </Field>
          <Field label="Cierra" htmlFor="turn-closes" required>
            <Input id="turn-closes" name="closesTime" type="time" className={`${FIELD} ${dayEnabled ? "" : "opacity-50"}`} defaultValue={hours.closesTime} required readOnly={!dayEnabled} />
          </Field>
        </div>
      </fieldset>

      <div className="flex gap-2">
        <Button type="submit" className="h-11 px-4 md:h-9" disabled={pending}>
          {pending ? "Guardando…" : editing ? "Guardar horario" : "Crear jornada"}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" className="h-11 px-4 md:h-9" onClick={onCancel} disabled={pending}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
