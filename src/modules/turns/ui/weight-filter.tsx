"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const FIELD = "h-11 w-20 md:h-9";

/** The "Peso (t)" filter of the table: a from–to range in tons; an empty end is no bound. */
export function WeightFilter({
  min,
  max,
  onMinChange,
  onMaxChange,
}: {
  min: string;
  max: string;
  onMinChange: (value: string) => void;
  onMaxChange: (value: string) => void;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="mb-1 text-xs text-muted-foreground">Peso (t)</legend>
      <div className="flex items-center gap-1.5">
        <Label htmlFor="turn-weight-min" className="sr-only">
          Peso mínimo en toneladas
        </Label>
        <Input id="turn-weight-min" inputMode="decimal" placeholder="Mín" className={FIELD} value={min} onChange={(e) => onMinChange(e.target.value)} />
        <span aria-hidden className="text-muted-foreground">
          –
        </span>
        <Label htmlFor="turn-weight-max" className="sr-only">
          Peso máximo en toneladas
        </Label>
        <Input id="turn-weight-max" inputMode="decimal" placeholder="Máx" className={FIELD} value={max} onChange={(e) => onMaxChange(e.target.value)} />
      </div>
    </fieldset>
  );
}
