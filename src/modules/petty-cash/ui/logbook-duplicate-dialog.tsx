"use client";

import { Dialog } from "@base-ui/react/dialog";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SERVICE_KIND_LABELS } from "@/modules/logbook/domain/logbook";
import { formatPrice } from "@/modules/sales/domain/sale-row";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import type { LogbookDuplicate } from "../application/petty-cash-commands";

/**
 * The bitácora already holds an entry of this vehicle, date and price that no expense is linked to.
 * Asks whether the expense takes it over or goes in as a new one.
 */
export function LogbookDuplicateDialog({
  existing,
  pending,
  onLink,
  onCreate,
  onCancel,
}: {
  existing: LogbookDuplicate | null;
  pending: boolean;
  onLink: (serviceId: number) => void;
  onCreate: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog.Root open={existing !== null} onOpenChange={(open) => !open && !pending && onCancel()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[60] bg-foreground/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-[60] w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-2xl border bg-popover p-5 text-popover-foreground shadow-soft outline-none transition-[opacity,scale] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none">
          <div className="flex gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn-foreground" aria-hidden />
            <div className="min-w-0 space-y-1">
              <Dialog.Title className="text-base leading-snug font-semibold tracking-tight">Ya hay un registro parecido</Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">
                La bitácora ya tiene un mantenimiento de {existing?.plate ? `el vehículo ${existing.plate}` : "este vehículo"}, de la misma fecha y el mismo valor. ¿Es el mismo?
              </Dialog.Description>
            </div>
          </div>
          {existing && (
            <div className="space-y-1 rounded-xl border bg-muted/40 p-3 text-sm">
              <p className="font-medium break-words whitespace-pre-line">{existing.description}</p>
              <p className="num text-muted-foreground">
                {formatDisplayDate(existing.date)} · {SERVICE_KIND_LABELS[existing.kind]}
                {existing.price !== null && ` · ${formatPrice(existing.price)}`}
              </p>
              {existing.provider && <p className="text-muted-foreground">{existing.provider}</p>}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Al vincularlo, ese registro se actualiza con los datos del gasto y desde entonces se corrige solo desde la planilla.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" className="h-11 px-4 md:h-10" disabled={pending} onClick={onCancel}>
              Volver al gasto
            </Button>
            <Button type="button" variant="outline" className="h-11 px-4 md:h-10" disabled={pending} onClick={onCreate}>
              Crear nueva
            </Button>
            <Button type="button" className="h-11 px-4 md:h-10" disabled={pending || existing === null} onClick={() => existing && onLink(existing.id)}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              Vincular a la existente
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
