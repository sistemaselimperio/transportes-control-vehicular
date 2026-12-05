"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { CompanyPointRow } from "../domain/company-point";
import type { TurnBoard } from "../domain/turn-board";
import { EnturnForm } from "./enturn-form";
import type { CatalogClient } from "./stop-draft";
import { TurnSheet } from "./turn-sheet";
import { JornadaStatus } from "./jornada-status";

/**
 * The "Enturnar" button and the dialog with the new-request flow; off when the window is not open. With
 * `dayLabel` the state of the jornada shows next to it (the enturner has no jornada bar).
 */
export function EnturnDialog({
  board,
  addresses,
  requireLocation,
  requirePoint,
  clients,
  points,
  large = false,
  dayLabel,
}: {
  board: TurnBoard;
  addresses: readonly string[];
  requireLocation: boolean;
  requirePoint: boolean;
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  large?: boolean;
  dayLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const { day } = board;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Button className={large ? "h-12 px-6 text-base md:h-11" : "h-11 px-4 md:h-9"} disabled={!board.canEnturn || !day} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Enturnar
      </Button>
      {dayLabel && <JornadaStatus status={board.status} day={day} dayLabel={dayLabel} />}
      <TurnSheet open={open} onOpenChange={setOpen} variant="dialog" title="Nueva solicitud" description="Agrega las paradas una a una: sube la remisión y revisa los datos.">
        {day && <EnturnForm turnDayId={day.id} addresses={addresses} requireLocation={requireLocation} requirePoint={requirePoint} clients={clients} points={points} onCreated={() => setOpen(false)} />}
      </TurnSheet>
    </div>
  );
}
