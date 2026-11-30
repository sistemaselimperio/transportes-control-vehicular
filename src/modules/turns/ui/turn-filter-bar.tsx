import { cn } from "@/lib/utils";
import { TURN_FILTERS, type TurnFilter } from "./turn-view-model";

/** Segmented filter of the queue: one button per view, `aria-pressed` on the active one. */
export function TurnFilterBar({ value, onChange }: { value: TurnFilter; onChange: (next: TurnFilter) => void }) {
  return (
    <div role="group" aria-label="Filtrar solicitudes" className="flex gap-1 overflow-x-auto rounded-lg bg-muted p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {TURN_FILTERS.map(({ key, label }) => {
        const pressed = key === value;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(key)}
            className={cn(
              "h-11 shrink-0 cursor-pointer rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/70 motion-reduce:transition-none md:h-9",
              pressed && "bg-card text-foreground shadow-sm",
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
