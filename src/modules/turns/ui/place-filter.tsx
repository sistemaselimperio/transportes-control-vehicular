"use client";

import { NativeSelect } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";
import { ALL_PLACES, type PlaceGroup } from "./turn-view-model";

/** The "Lugar" filter of the table: the places of the shown requests grouped by city; a whole city or one place. */
export function PlaceFilter({ groups, value, onChange }: { groups: readonly PlaceGroup[]; value: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor="turn-place" className="text-xs text-muted-foreground">
        Lugar
      </Label>
      <NativeSelect id="turn-place" className="h-11 max-w-72 md:h-9" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={ALL_PLACES}>Todos los lugares</option>
        {groups.map((group) => (
          <optgroup key={group.value} label={group.city}>
            <option value={group.value}>{group.city === "Sin ciudad" ? "Todos sin ciudad" : `Todo ${group.city}`}</option>
            {group.places.map((place) => (
              <option key={place.value} value={place.value}>
                {place.label}
              </option>
            ))}
          </optgroup>
        ))}
      </NativeSelect>
    </div>
  );
}
