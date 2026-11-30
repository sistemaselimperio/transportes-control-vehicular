"use client";

import { cn } from "@/lib/utils";
import { PAY_UNITS, PAY_UNIT_LABELS, type PayUnit } from "../domain/pay-unit";

/** Compact two-option control for what a cotero is paid by ("Toneladas" / "Bultos"). */
export function PayUnitToggle({
  value,
  onChange,
  label = "Cobra por",
  disabled = false,
}: {
  value: PayUnit;
  onChange: (unit: PayUnit) => void;
  /** The accessible name of the group. */
  label?: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-10 rounded-lg border bg-card p-0.5 md:h-9">
      {PAY_UNITS.map((unit) => {
        const on = unit === value;
        return (
          <button
            key={unit}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => !on && onChange(unit)}
            className={cn(
              "min-w-20 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60",
              on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {PAY_UNIT_LABELS[unit]}
          </button>
        );
      })}
    </div>
  );
}
