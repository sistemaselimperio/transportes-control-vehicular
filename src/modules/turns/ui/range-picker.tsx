"use client";

import { CalendarRange } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { rangeHref, type TurnRange } from "../domain/turn-range";
import type { TurnsViewKey } from "../domain/turns-view";
import { TurnSheet } from "./turn-sheet";
import { BTN, BTN_WIDE, FIELD } from "./turn-styles";
import { rangeLabel } from "./turn-view-model";

/** The from–to button of the screen: it shows the range and opens a dialog to change it. */
export function RangePicker({ range, today, view }: { range: TurnRange; today: string; view?: TurnsViewKey }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const isToday = range.from === today && range.to === today;

  function goTo(next: TurnRange) {
    setOpen(false);
    startNavigation(() => router.push(rangeHref(next, today, view)));
  }

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" className={BTN} onClick={() => setOpen(true)} disabled={navigating} aria-label={`Rango de fechas: ${rangeLabel(range, today)}. Cambiar`}>
        <CalendarRange aria-hidden />
        {rangeLabel(range, today)}
      </Button>
      {!isToday && (
        <Button variant="outline" className={BTN} onClick={() => goTo({ from: today, to: today })} disabled={navigating}>
          Hoy
        </Button>
      )}

      <TurnSheet open={open} onOpenChange={setOpen} variant="dialog" size="sm" title="Rango de fechas">
        <RangeForm range={range} today={today} onApply={goTo} onCancel={() => setOpen(false)} />
      </TurnSheet>
    </div>
  );
}

function RangeForm({ range, today, onApply, onCancel }: { range: TurnRange; today: string; onApply: (range: TurnRange) => void; onCancel: () => void }) {
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const valid = from !== "" && to !== "";

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        // A reversed range is swapped, the server would do the same.
        onApply(from <= to ? { from, to } : { from: to, to: from });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="turn-range-from">Desde</Label>
          <Input id="turn-range-from" type="date" className={FIELD} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="turn-range-to">Hasta</Label>
          <Input id="turn-range-to" type="date" className={FIELD} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} required />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" className={BTN} onClick={() => onApply({ from: today, to: today })}>
          Solo hoy
        </Button>
        <Button type="button" variant="outline" className={BTN} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" className={BTN_WIDE} disabled={!valid}>
          Ver
        </Button>
      </div>
    </form>
  );
}
