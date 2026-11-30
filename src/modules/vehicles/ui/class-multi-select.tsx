"use client";

import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** What the trigger reads: "Todas", the one class chosen, or how many are chosen. */
function summary(selected: readonly string[]): string {
  if (selected.length === 0) return "Todas";
  if (selected.length === 1) return selected[0]!;
  return `${selected.length} clases`;
}

/** Vehicle class filter: a select-like trigger that opens a checkbox list (several at once). */
export function ClassMultiSelect({
  id,
  classes,
  selected,
  onToggle,
  onClear,
}: {
  id: string;
  classes: readonly string[];
  /** Chosen classes; empty means all. */
  selected: readonly string[];
  onToggle: (className: string) => void;
  onClear: () => void;
}) {
  // Own wrapper: when open, Base UI adds focus-guard spans next to the trigger. As direct children of
  // the field's `space-y` stack they made the trigger "not last", gaining a margin that shifted the bar.
  return (
    <div>
      <Popover.Root>
        <Popover.Trigger
          id={id}
          className={cn(
            "flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border bg-card px-3 text-sm outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted md:h-9 md:w-44",
            selected.length > 0 && "border-brand",
          )}
        >
          <span className="truncate">{summary(selected)}</span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            side="bottom"
            align="start"
            sideOffset={6}
            className="z-50"
          >
            {/* Mouse/touch keep focus on the trigger: focusing the popup before it is positioned scrolled the page. */}
            <Popover.Popup
              initialFocus={(openType) => openType === "keyboard"}
              className="w-[min(16rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-popover shadow-soft outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0"
            >
              <Popover.Title className="border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
                Clases de vehículo
              </Popover.Title>
              <ul className="max-h-72 overflow-y-auto py-1 text-sm">
                {classes.map((c) => {
                  const on = selected.includes(c);
                  return (
                    <li key={c}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => onToggle(c)}
                        className="flex h-11 w-full items-center gap-2.5 px-3 text-left outline-none transition-colors duration-150 hover:bg-muted focus-visible:bg-muted md:h-9"
                      >
                        <span
                          className={cn(
                            "flex size-4 shrink-0 items-center justify-center rounded border",
                            on ? "border-brand bg-brand text-white" : "bg-card",
                          )}
                          aria-hidden
                        >
                          {on && <Check className="size-3" />}
                        </span>
                        {c}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="border-t p-1">
                <button
                  type="button"
                  onClick={onClear}
                  disabled={selected.length === 0}
                  className="h-11 w-full rounded-md px-3 text-left text-sm text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50 md:h-9"
                >
                  Limpiar (todas las clases)
                </button>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
