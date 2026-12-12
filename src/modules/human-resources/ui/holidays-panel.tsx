"use client";

import { RefreshCw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { addLocalHolidayAction, deleteLocalHolidayAction } from "../application/settings-actions";
import { syncHolidaysAction } from "../application/novelty-actions";
import type { SettingsView } from "../application/settings-queries";

const PATH = "/recursos-humanos/configuracion";

/** Holidays of one year: the official ones loaded from the public service and the local (municipal) ones added by hand. */
export function HolidaysPanel({ holidays, year, years, onDone }: Pick<SettingsView, "holidays" | "year" | "years"> & { onDone: (message: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => ReturnType<typeof addLocalHolidayAction>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        after?.();
        onDone(result.message);
      } else setError(result.error);
    });
  }

  return (
    <section className="space-y-3" aria-labelledby="holidays-title">
      <div>
        <h2 id="holidays-title" className="text-lg font-semibold">
          Días festivos
        </h2>
        <p className="text-sm text-muted-foreground">
          Se cargan desde la base de datos oficial de Colombia y, junto con los domingos, se excluyen del cálculo de vacaciones, permisos, incapacidades y licencias. Si el servicio no responde, no se inventa ninguna fecha.
        </p>
      </div>

      <div className="panel space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* A plain GET form: the year lives in the URL. */}
          <form method="get" action={PATH} className="flex items-center gap-2">
            <Label htmlFor="holiday-year" className="text-sm">
              Año
            </Label>
            <NativeSelect id="holiday-year" name="anio" defaultValue={String(year)} className="h-10 w-28 md:h-9">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </NativeSelect>
            <Button type="submit" variant="secondary" className="h-10 px-3 md:h-9">
              Ver
            </Button>
          </form>
          <span className="text-sm text-muted-foreground">
            {holidays.length} festivos en {year}
          </span>
          <Button type="button" variant="outline" className="h-10 gap-1.5 px-3 md:h-9" disabled={pending} onClick={() => run(() => syncHolidaysAction(year))}>
            <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} aria-hidden />
            Cargar {year} desde Internet
          </Button>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
            {error}
          </p>
        )}

        {holidays.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay festivos cargados para {year}.</p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {holidays.map((h) => (
              <li key={h.date} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  <span className="tabular-nums text-muted-foreground">{formatDisplayDate(h.date)}</span> — {h.name}
                  {h.source === "local" && <span className="ml-1 text-xs text-muted-foreground">(local)</span>}
                </span>
                {h.source === "local" && (
                  <Button type="button" variant="ghost" size="icon" aria-label={`Eliminar festivo local ${h.name}`} disabled={pending} onClick={() => run(() => deleteLocalHolidayAction(h.date))}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <form
          className="grid gap-3 border-t pt-4 sm:grid-cols-[180px_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const fd = new FormData(form);
            run(() => addLocalHolidayAction(fd), () => form.reset());
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="holiday-date">Festivo local (municipal)</Label>
            <Input id="holiday-date" name="date" type="date" required className="h-10 md:h-9" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="holiday-name">Nombre</Label>
            <Input id="holiday-name" name="name" placeholder="Ej: Fiestas del municipio" maxLength={120} required className="h-10 md:h-9" />
          </div>
          <Button type="submit" variant="secondary" className="h-10 px-4 md:h-9" disabled={pending}>
            Agregar festivo local
          </Button>
        </form>
      </div>
    </section>
  );
}
