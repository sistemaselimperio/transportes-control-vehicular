"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { TurnBoard } from "../domain/turn-board";
import { EnturnForm } from "./enturn-form";
import { TurnSheet } from "./turn-sheet";
import { enturnStatusLabel } from "./turn-view-model";

/** The "Enturnar" button and the dialog with the new-request flow; off, with its status next to it, when the window is not open. */
export function EnturnDialog({ board, addresses, large = false }: { board: TurnBoard; addresses: readonly string[]; large?: boolean }) {
  const [open, setOpen] = useState(false);
  const { day } = board;
  const status = board.canEnturn ? null : enturnStatusLabel(board.status, day);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button className={large ? "h-12 px-6 text-base md:h-11" : "h-11 px-4 md:h-9"} disabled={!board.canEnturn || !day} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Enturnar
      </Button>
      {status && (
        <p role="status" className="text-sm font-medium text-muted-foreground">
          {status}
        </p>
      )}
      <TurnSheet open={open} onOpenChange={setOpen} variant="dialog" title="Nueva solicitud" description="Sube la remisión y revisa los datos.">
        {day && <EnturnForm turnDayId={day.id} addresses={addresses} onCreated={() => setOpen(false)} />}
      </TurnSheet>
    </div>
  );
}
