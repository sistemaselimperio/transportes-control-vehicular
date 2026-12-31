import { AlertTriangle, CircleCheck, Clock } from "lucide-react";
import { PlateText } from "@/components/app/plate-text";
import { cn } from "@/lib/utils";
import type { MuleCellEntry, MuleStatus } from "../domain/mule-allotment";

export const MULE_STATUS_META: Record<MuleStatus, { label: string; icon: typeof Clock; tone: string }> = {
  pendiente: { label: "Pendiente", icon: Clock, tone: "bg-warn text-warn-foreground ring-warn-foreground/25" },
  confirmada: { label: "Confirmada", icon: CircleCheck, tone: "bg-ok text-ok-foreground ring-ok-foreground/25" },
};

/** One mula of a cell: plate, status (icon, words for screen readers and tone), the alert of a stopped one and the comment, whole in the detail. */
export function MuleChip({ entry, onOpen }: { entry: MuleCellEntry; onOpen: (entry: MuleCellEntry) => void }) {
  const { label, icon: Icon, tone } = MULE_STATUS_META[entry.status];
  return (
    <button
      type="button"
      onClick={() => onOpen(entry)}
      title={label}
      className={cn(
        "flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 ring-1 ring-inset outline-none transition-opacity hover:opacity-85 focus-visible:ring-3 focus-visible:ring-ring/70 motion-reduce:transition-none md:min-h-9",
        tone,
      )}
    >
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="num whitespace-nowrap">
          <PlateText plate={entry.plate} />
        </span>
        <span className="sr-only">, {label}. Ver detalle</span>
      </span>
      {entry.alert && (
        <span className="flex w-fit items-center gap-1 rounded bg-danger px-1 text-xs font-medium text-danger-foreground">
          <AlertTriangle className="size-3 shrink-0" aria-hidden />
          {entry.alert}
        </span>
      )}
      {entry.comment && <span className="line-clamp-3 max-w-full text-center text-xs leading-4 break-words">{entry.comment}</span>}
    </button>
  );
}
