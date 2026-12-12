"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { dayMarks, type CalendarEvents } from "../domain/dashboard";
import { MONTHS_LONG } from "../domain/document-dates";

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

const LEGEND = [
  { key: "incapacidad", label: "Incapacidad", dot: "bg-destructive" },
  { key: "permiso", label: "Permiso", dot: "bg-warn-foreground" },
  { key: "vencimiento", label: "Vence contrato", dot: "bg-brand" },
  { key: "salida", label: "Salida", dot: "bg-muted-foreground" },
] as const;

/** A month calendar that marks the days with an incapacity, a leave, a contract ending or an exit. It only reads dates, never names. */
export function DashboardCalendar({ events, today }: { events: CalendarEvents; today: string }) {
  const [cursor, setCursor] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 });

  const days = useMemo(() => {
    const total = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
    const offset = (new Date(Date.UTC(cursor.year, cursor.month, 1)).getUTCDay() + 6) % 7; // Monday first
    const month = String(cursor.month + 1).padStart(2, "0");
    return [...Array.from({ length: offset }, () => null), ...Array.from({ length: total }, (_, i) => `${cursor.year}-${month}-${String(i + 1).padStart(2, "0")}`)];
  }, [cursor]);

  const shift = (delta: number) => {
    const d = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  };

  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold" aria-live="polite">
          {MONTHS_LONG[cursor.month]} {cursor.year}
        </p>
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="icon" aria-label="Mes anterior" onClick={() => shift(-1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Mes siguiente" onClick={() => shift(1)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground" aria-hidden>
        {WEEKDAYS.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {days.map((day, i) => {
          if (!day) return <span key={`empty-${i}`} />;
          const marks = dayMarks(day, events);
          const text = LEGEND.filter((l) => marks[l.key]).map((l) => l.label);
          return (
            <div
              key={day}
              aria-label={text.length > 0 ? `${Number(day.slice(8))}: ${text.join(", ")}` : undefined}
              className={cn("flex h-9 flex-col items-center justify-center rounded-md text-xs", day === today && "bg-muted font-semibold")}
            >
              <span className="num leading-none">{Number(day.slice(8))}</span>
              <span className="mt-1 flex gap-0.5" aria-hidden>
                {LEGEND.map((l) => marks[l.key] && <i key={l.key} className={cn("size-1.5 rounded-full", l.dot)} />)}
              </span>
            </div>
          );
        })}
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {LEGEND.map((l) => (
          <li key={l.key} className="flex items-center gap-1">
            <i className={cn("size-1.5 rounded-full", l.dot)} aria-hidden /> {l.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
