"use client";

import { CalendarOff } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { syncHolidaysAction } from "../application/novelty-actions";

/**
 * Warns that a year has no holidays stored, so its day counts treat holidays as working days, and
 * offers to load them from the public service. Nothing is invented when the service is down.
 */
export function HolidaySyncNotice({ years, onDone }: { years: readonly number[]; onDone: (message: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (years.length === 0) return null;

  function load(year: number) {
    setError(null);
    startTransition(async () => {
      const result = await syncHolidaysAction(year);
      if (result.ok) onDone(result.message);
      else setError(result.error);
    });
  }

  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warn/60 bg-warn/30 p-3 text-sm">
      <CalendarOff className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        No hay festivos cargados para {years.join(" ni ")}: los días laborales se cuentan como si no hubiera festivos hasta cargarlos.
        {error && <span className="mt-1 block text-destructive">{error}</span>}
      </p>
      <div className="flex gap-2">
        {years.map((year) => (
          <Button key={year} type="button" variant="outline" size="sm" className="h-9 px-3 md:h-8" disabled={pending} onClick={() => load(year)}>
            {pending ? "Cargando…" : `Cargar festivos ${year}`}
          </Button>
        ))}
      </div>
    </div>
  );
}
