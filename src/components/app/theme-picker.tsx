"use client";

import { useSyncExternalStore } from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, Palette } from "lucide-react";
import { THEME_OPTIONS, applyTheme, parseTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** <html data-theme> is the single source of truth; re-render whenever it changes. */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const readTheme = (): Theme => parseTheme(document.documentElement.dataset.theme);
// The server does not know the browser's choice: nothing is marked until hydration.
const readServerTheme = (): Theme | null => null;

/**
 * A palette button that opens this browser's theme swatches; the choice is stored locally,
 * never on the server.
 */
export function ThemePicker() {
  const current = useSyncExternalStore(subscribe, readTheme, readServerTheme);

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Cambiar color del sistema"
        title="Color del sistema"
        className={cn(
          "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground active:translate-y-px data-popup-open:bg-muted data-popup-open:text-foreground motion-reduce:transition-none md:size-9",
          "outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
        )}
      >
        <Palette className="size-[18px]" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="end" sideOffset={8} className="z-50">
          <Popover.Popup className="rounded-xl bg-popover p-3 text-popover-foreground shadow-soft outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none">
            <Popover.Title className="mb-2 text-sm font-semibold">Color del sistema</Popover.Title>
            <div role="group" aria-label="Color del sistema" className="flex flex-col gap-1">
              {THEME_OPTIONS.map((option) => {
                const selected = current === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => applyTheme(option.value)}
                    aria-pressed={selected}
                    className={cn(
                      "flex h-11 min-w-40 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm transition-colors duration-150 hover:bg-muted motion-reduce:transition-none md:h-9",
                      "outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                      selected && "bg-muted font-semibold",
                    )}
                  >
                    <span
                      aria-hidden
                      style={{ backgroundColor: option.swatch }}
                      className="size-5 shrink-0 rounded-full border border-foreground/25"
                    />
                    <span className="flex-1 text-left">{option.label}</span>
                    {selected && <Check className="size-4" aria-hidden />}
                  </button>
                );
              })}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
