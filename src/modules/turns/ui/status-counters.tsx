import { cn } from "@/lib/utils";
import { ICON_TONE, StatusIcon } from "./turn-status-badge";
import { counterItems, statusMeta, type TurnFilter } from "./turn-view-model";
import type { TurnStatus } from "../domain/turn-status";

/** Status counters that filter the table: one button per view with its count, `aria-pressed` on the active one. */
export function StatusCounters({ turns, value, onChange }: { turns: ReadonlyArray<{ status: TurnStatus }>; value: TurnFilter; onChange: (next: TurnFilter) => void }) {
  return (
    <div role="group" aria-label="Filtrar solicitudes por estado" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {counterItems(turns).map(({ key, label, count }) => {
        const pressed = key === value;
        const isStatus = key !== "activas" && key !== "todas";
        return (
          <button
            key={key}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(key)}
            className={cn(
              "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/70 motion-reduce:transition-none md:h-9",
              pressed && "border-foreground/40 bg-muted text-foreground",
            )}
          >
            {isStatus && <StatusIcon status={key} className={cn("size-4", ICON_TONE[statusMeta(key).tone])} />}
            {label}
            <span className="num rounded-md bg-background px-1.5 py-0.5 text-xs font-semibold text-foreground">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
