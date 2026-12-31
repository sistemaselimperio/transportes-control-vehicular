"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CompanyPointRow } from "../domain/company-point";
import { enturnDateAvailability, type EnturnOption } from "../domain/enturn-options";
import { addDays, MAX_ADVANCE_DAYS } from "../domain/turn-calendar";
import type { JornadaWindows } from "../domain/turn-rules";
import { EnturnForm } from "./enturn-form";
import type { CatalogClient } from "./stop-draft";
import { RestrictionNotice } from "./cargo-restriction";
import { TurnSheet } from "./turn-sheet";
import { FIELD } from "./turn-styles";
import { enturnOptionLabel, receptionSummary } from "./turn-view-model";
import { JornadaStatus } from "./jornada-status";

/**
 * The "Enturnar" button and the dialog with the new-request flow. The dialog starts with "¿Para cuándo?": a date
 * picker from today up to 30 days ahead (never a Sunday). Today and the next working day follow the reception
 * windows (`options` says which are open for the user); any later date is booked at any hour and its jornada is
 * created when the request is sent. With `showStatus` what is received today shows next to the button (the
 * enturner has no jornada bar).
 */
export function EnturnDialog({
  reception,
  now,
  today,
  options,
  defaultDate,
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
  defaultDate: string;
  addresses: readonly string[];
  requireLocation: boolean;
  requirePoint: boolean;
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  large?: boolean;
  showStatus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(defaultDate);
  const availability = date === "" ? ({ ok: false, message: "Elige una fecha." } as const) : enturnDateAvailability({ date, today, options });

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Button className={large ? "h-12 px-6 text-base md:h-11" : "h-11 px-4 md:h-9"} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Enturnar
      </Button>
      {showStatus && <JornadaStatus summary={receptionSummary({ today, ...reception, now })} />}
      <TurnSheet open={open} onOpenChange={setOpen} variant="dialog" title="Nueva solicitud" description="Agrega las paradas una a una: sube la remisión y revisa los datos.">
        <div className="space-y-4">
          <div className="sm:max-w-xs">
            <Field label="¿Para cuándo?" htmlFor="turn-for-when" hint={availability.ok ? enturnOptionLabel({ date, kind: "other", origin: availability.origin }) : undefined}>
              <Input
                id="turn-for-when"
                type="date"
                className={FIELD}
                value={date}
                min={today}
                max={addDays(today, MAX_ADVANCE_DAYS)}
                aria-invalid={!availability.ok}
                aria-describedby={availability.ok ? undefined : "turn-for-when-problem"}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </Field>
            {!availability.ok && (
              <p id="turn-for-when-problem" role="alert" className="mt-1.5 text-sm text-destructive">
                {availability.message}
              </p>
            )}
          </div>
          {availability.ok && <RestrictionNotice dates={[date]} />}
          {/* Kept mounted while the date cannot be used, so the stops already added are not lost. */}
          <div hidden={!availability.ok}>
            <EnturnForm date={date} addresses={addresses} requireLocation={requireLocation} requirePoint={requirePoint} clients={clients} points={points} onCreated={() => setOpen(false)} />
          </div>
        </div>
      </TurnSheet>
    </div>
  );
}
