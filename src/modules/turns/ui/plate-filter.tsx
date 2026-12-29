"use client";

import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

/** The "Placa" filter of the admin's table: one assigned vehicle. */
export function PlateFilter({ plates, value, onChange }: { plates: readonly string[]; value: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor="turn-plate" className="text-xs text-muted-foreground">
        Placa
      </Label>
      <NativeSelect id="turn-plate" className="h-11 md:h-9" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Todas las placas</option>
        {plates.map((plate) => (
          <option key={plate} value={plate}>
            {plate}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
