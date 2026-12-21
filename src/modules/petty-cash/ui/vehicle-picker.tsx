"use client";

import { X } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { MAX_EXPENSE_PLATES } from "../domain/expense";
import type { VehicleOption } from "../domain/petty-cash-rows";
import { VehicleChip } from "./expense-badges";

/** Dropdown value for a destination that is not a fleet vehicle (a plant, a yard...); typed by hand. */
const OTHER_DESTINATION = "__other__";

const FIELD = "h-11 md:h-10";

/**
 * The vehicles of an expense: one or more fleet plates (the first one is the primary), or one free-text
 * destination, never both. It posts `vehicle` (the primary plate or the typed destination) and
 * `extraVehicles` (the other plates, comma-separated). The value is not split among the plates.
 */
export function VehiclePicker({
  vehicles,
  plates,
  onPlates,
  other,
  onOther,
  otherDefault,
  error,
  onEdit,
}: {
  vehicles: readonly VehicleOption[];
  plates: readonly string[];
  onPlates: (next: string[]) => void;
  /** The destination is free text instead of fleet plates. */
  other: boolean;
  onOther: (on: boolean) => void;
  otherDefault: string;
  error?: string;
  onEdit: () => void;
}) {
  // The fleet not chosen yet, grouped by class for the dropdown.
  const groups = useMemo(() => {
    const byClass = new Map<string, string[]>();
    for (const v of vehicles) {
      if (!plates.includes(v.plate)) byClass.set(v.className, [...(byClass.get(v.className) ?? []), v.plate]);
    }
    return [...byClass.entries()];
  }, [vehicles, plates]);
  const full = plates.length >= MAX_EXPENSE_PLATES;
  const aria = { "aria-invalid": error ? true : undefined, "aria-describedby": "expense-vehicle-msg" };

  if (other) {
    return (
      <div className="space-y-1">
        <Input
          id="expense-vehicle"
          name="vehicle"
          aria-label="Otro destino"
          placeholder="Por ejemplo, PLANTA F. MIRAMAR"
          className={FIELD}
          defaultValue={otherDefault}
          maxLength={80}
          autoComplete="off"
          autoCapitalize="characters"
          autoFocus={otherDefault === ""}
          onChange={onEdit}
          {...aria}
        />
        <Button type="button" variant="link" className="h-11 px-0 md:h-9" onClick={() => onOther(false)}>
          Elegir placas de la flota
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {plates.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Placas del gasto">
          {plates.map((plate, i) => (
            <li key={plate} className="inline-flex items-center gap-1 rounded-lg border bg-muted/40 py-0.5 pr-0.5 pl-2">
              <VehicleChip label={plate} />
              {i === 0 && plates.length > 1 && <span className="text-[11px] text-muted-foreground">Principal</span>}
              <button
                type="button"
                aria-label={`Quitar la placa ${plate}`}
                className="flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                onClick={() => {
                  onPlates(plates.filter((p) => p !== plate));
                  onEdit();
                }}
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <NativeSelect
        id="expense-vehicle"
        className={FIELD}
        value=""
        disabled={full}
        onChange={(e) => {
          const choice = e.target.value;
          if (choice === "") return;
          if (choice === OTHER_DESTINATION) onOther(true);
          else onPlates([...plates, choice]);
          onEdit();
        }}
        {...aria}
      >
        <option value="">{plates.length === 0 ? "Elige una placa…" : "Agregar otra placa…"}</option>
        {groups.map(([className, available]) => (
          <optgroup key={className} label={className}>
            {available.map((plate) => (
              <option key={plate} value={plate}>
                {plate}
              </option>
            ))}
          </optgroup>
        ))}
        {plates.length === 0 && <option value={OTHER_DESTINATION}>Otro destino (escribir)…</option>}
      </NativeSelect>
      {full && <p className="text-xs text-muted-foreground">Un gasto admite hasta {MAX_EXPENSE_PLATES} vehículos.</p>}
      <input type="hidden" name="vehicle" value={plates[0] ?? ""} />
      <input type="hidden" name="extraVehicles" value={plates.slice(1).join(",")} />
    </div>
  );
}
