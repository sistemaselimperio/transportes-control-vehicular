"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import type { CompanyPointRow } from "../domain/company-point";
import type { EnturnOption } from "../domain/enturn-options";
import type { JornadaWindows } from "../domain/turn-rules";
import { EnturnForm } from "./enturn-form";
import type { CatalogClient } from "./stop-draft";
import { TurnSheet } from "./turn-sheet";
import { FIELD } from "./turn-styles";
import { enturnOptionLabel, receptionSummary } from "./turn-view-model";
import { JornadaStatus } from "./jornada-status";

/**
 * The "Enturnar" button and the dialog with the new-request flow. The dialog starts with "¿Para cuándo?": the
 * jornadas the user may enturn on right now ("Para mañana" first, then "Para hoy"); the button is off when there
 * is none. With `showStatus` what is received today shows next to it (the enturner has no jornada bar).
 */
export function EnturnDialog({
  reception,
  now,
  today,
  options,
  defaultDayId,
  addresses,
  requireLocation,
  requirePoint,
  clients,
  points,
  large = false,
  showStatus = false,
}: {
  reception: { todayDay: JornadaWindows | null; nextDay: JornadaWindows | null };
  now: Date;
  today: string;
  options: readonly EnturnOption[];
  defaultDayId: number | null;
  addresses: readonly string[];
  requireLocation: boolean;
  requirePoint: boolean;
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  large?: boolean;
  showStatus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  // A choice that is no longer offered (the page refreshed, a window closed) falls back to the default.
  const selected = options.find((o) => o.dayId === chosen) ?? options.find((o) => o.dayId === defaultDayId) ?? options[0];

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Button className={large ? "h-12 px-6 text-base md:h-11" : "h-11 px-4 md:h-9"} disabled={options.length === 0} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Enturnar
      </Button>
      {showStatus && <JornadaStatus summary={receptionSummary({ today, ...reception, now })} />}
      <TurnSheet open={open} onOpenChange={setOpen} variant="dialog" title="Nueva solicitud" description="Agrega las paradas una a una: sube la remisión y revisa los datos.">
        {selected && (
          <div className="space-y-4">
            <div className="sm:max-w-xs">
              <Field label="¿Para cuándo?" htmlFor="turn-for-when">
                <NativeSelect id="turn-for-when" className={FIELD} value={selected.dayId} onChange={(e) => setChosen(Number(e.target.value))}>
                  {options.map((o) => (
                    <option key={o.dayId} value={o.dayId}>
                      {enturnOptionLabel(o, today)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <EnturnForm turnDayId={selected.dayId} addresses={addresses} requireLocation={requireLocation} requirePoint={requirePoint} clients={clients} points={points} onCreated={() => setOpen(false)} />
          </div>
        )}
      </TurnSheet>
    </div>
  );
}
