"use client";

import { AlertTriangle, CircleCheck, Clock, Loader2 } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Field } from "@/components/app/action-form";
import { PlateText } from "@/components/app/plate-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { assignTurnAction } from "../application/turn-actions";
import { MIN_DURATION_MINUTES } from "../application/turn-schemas";
import { suggestVehicles, type SuggestionVehicle } from "../domain/assignment-suggestions";
import { MAX_DURATION_MINUTES } from "../domain/duration-estimate";
import { formatDuration } from "../domain/remission";
import type { TurnView } from "../domain/turn-board";
import { InlineError } from "./inline-error";
import { PlatePicker, type Vehicle } from "./plate-picker";
import { BTN, FIELD } from "./turn-styles";
import { availabilityLabel, capacityFit } from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";

/**
 * Inline vehicle chooser for the admin: the vehicles that can carry the load, free ones first, with the
 * expected duration of the trip (the usual one for the address, adjustable). Picking a busy or a too small
 * vehicle is allowed: the server only warns.
 */
export function AssignPanel({
  turn,
  turns,
  vehicles,
  onDone,
  onClose,
}: {
  turn: TurnView;
  turns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const { run, pending, error } = useTurnAction(onDone);
  const id = useId();
  const [minutes, setMinutes] = useState(String(turn.estimatedDurationMinutes ?? turn.suggestedDurationMinutes));
  const [other, setOther] = useState<Vehicle | null>(null);
  const parsed = Number(minutes);
  const durationValid = Number.isInteger(parsed) && parsed >= MIN_DURATION_MINUTES && parsed <= MAX_DURATION_MINUTES;
  const durationMinutes = durationValid ? parsed : turn.suggestedDurationMinutes;

  const suggestions = useMemo(
    () => suggestVehicles({ request: { id: turn.id, neededAt: turn.neededAt, weightTons: turn.weightTons, durationMinutes }, vehicles, turns }),
    [turn.id, turn.neededAt, turn.weightTons, durationMinutes, vehicles, turns],
  );
  // Vehicles without a known capacity are never suggested, but can still be picked by plate.
  const unsuggested = useMemo(() => vehicles.filter((v) => !suggestions.some((s) => s.vehicleId === v.id)), [vehicles, suggestions]);

  const assign = (vehicleId: number) => run(() => assignTurnAction(turn.id, { vehicleId, ...(durationValid ? { durationMinutes: parsed } : {}) }), onClose);

  return (
    <div className="space-y-3 rounded-lg bg-muted p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-52">
          <Field label="Duración estimada (min)" htmlFor={`${id}-minutes`}>
            <Input
              id={`${id}-minutes`}
              className={FIELD}
              type="number"
              inputMode="numeric"
              min={MIN_DURATION_MINUTES}
              max={MAX_DURATION_MINUTES}
              step={5}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              aria-invalid={durationValid ? undefined : true}
            />
          </Field>
        </div>
        <p className="min-w-0 flex-1 pb-2 text-xs text-muted-foreground">
          Habitual para este lugar: {formatDuration(turn.suggestedDurationMinutes)}
          {turn.weightTons !== null && <> · Carga: {formatCapacityTons(turn.weightTons)}</>}
        </p>
        {pending && <Loader2 className="mb-2 animate-spin motion-reduce:animate-none" aria-hidden />}
        <Button type="button" variant="outline" className={cn(BTN, "ml-auto")} disabled={pending} onClick={onClose}>
          Cerrar
        </Button>
      </div>
      {!durationValid && (
        <p role="alert" className="flex items-start gap-2 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          La duración debe estar entre {MIN_DURATION_MINUTES} minutos y 24 horas; se usará {formatDuration(durationMinutes)}.
        </p>
      )}

      {suggestions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay vehículos activos con capacidad registrada.</p>
      ) : (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Elige un vehículo</p>
          <ul className="grid gap-2 sm:grid-cols-2" aria-label="Vehículos sugeridos">
            {suggestions.map((s) => {
              const fit = capacityFit(s.capacity, turn.weightTons);
              const availability = availabilityLabel(s.busyUntil);
              return (
                <li key={s.vehicleId}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => assign(s.vehicleId)}
                    aria-label={`Asignar el vehículo ${s.plate}: ${formatCapacityTons(s.capacity)}, ${fit.text}, ${availability.text}`}
                    className="flex min-h-11 w-full flex-col gap-1 rounded-lg border bg-card px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 motion-reduce:transition-none"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="num font-semibold">
                        <PlateText plate={s.plate} />
                      </span>
                      <span className="num text-muted-foreground">{formatCapacityTons(s.capacity)}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium">
                      <span className={cn("inline-flex items-center gap-1", fit.fits === false ? "text-danger-foreground" : fit.fits ? "text-ok-foreground" : "text-muted-foreground")}>
                        {fit.fits === false ? <AlertTriangle className="size-3.5" aria-hidden /> : fit.fits ? <CircleCheck className="size-3.5" aria-hidden /> : null}
                        {fit.text}
                      </span>
                      <span className={cn("inline-flex items-center gap-1", availability.busy ? "text-warn-foreground" : "text-ok-foreground")}>
                        {availability.busy ? <Clock className="size-3.5" aria-hidden /> : <CircleCheck className="size-3.5" aria-hidden />}
                        {availability.text}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {unsuggested.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Otra placa (sin capacidad registrada):</p>
          <div className="w-full sm:w-56">
            <PlatePicker
              id={`turn-assign-${turn.id}`}
              vehicles={unsuggested}
              selected={other}
              invalid={false}
              onSelect={(vehicle) => {
                setOther(vehicle);
                if (vehicle) assign(vehicle.id);
              }}
            />
          </div>
        </div>
      )}
      <InlineError error={error} />
    </div>
  );
}
