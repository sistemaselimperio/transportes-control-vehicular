"use client";

import { AlertTriangle, CircleCheck, Loader2, Search } from "lucide-react";
import { useId, useMemo, useState, type FormEvent } from "react";
import { PlateText } from "@/components/app/plate-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { assignTurnAction } from "../application/turn-actions";
import { rankVehicles, type SuggestionVehicle, type VehicleOption } from "../domain/assignment-suggestions";
import { warningKey } from "../domain/load-schedule";
import { muleAssignNotice, muleKey, type MuleGroup } from "../domain/mule-allotment";
import type { TurnView } from "../domain/turn-board";
import { RestrictionNotice } from "./cargo-restriction";
import { BTN, FIELD } from "./turn-styles";
import { matchesPlate, vehicleStatusText } from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";

/**
 * Inline vehicle chooser for the admin. Every active vehicle is listed with its trips on the jornada of the
 * request ("1 viaje") and what is left of its capacity that day (informative: an exceeded day does not block).
 * The ones where the request fits in the vehicle come first (tightest fit first) and can be picked; the ones it is
 * heavier than are shown disabled with the reason. The server checks again and its refusal arrives as a toast.
 */
export function AssignPanel({
  turn,
  turns,
  vehicles,
  scheduleWarnings,
  muleGroups,
  onClose,
}: {
  turn: TurnView;
  turns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  /** Scheduled loads by date and vehicle: a notice only, it never disables or reorders. */
  scheduleWarnings: Readonly<Record<string, string>>;
  /** The mula group by date and vehicle: a notice only too. */
  muleGroups: Readonly<Record<string, MuleGroup>>;
  onClose: () => void;
}) {
  const { run, pending } = useTurnAction();
  const searchId = useId();
  const [query, setQuery] = useState("");

  const options = useMemo(() => rankVehicles({ requestId: turn.id, requestTons: turn.weightTons, vehicles, turns }), [turn.id, turn.weightTons, vehicles, turns]);
  const shown = useMemo(() => options.filter((o) => matchesPlate(o.plate, query)), [options, query]);

  const assign = (vehicleId: number) => run(() => assignTurnAction(turn.id, { vehicleId }), onClose);

  // Enter in the search box picks the first vehicle that fits, so a typed plate does not need the mouse.
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const first = shown.find((o) => o.state === "fits");
    if (first && !pending) assign(first.vehicleId);
  }

  return (
    <div className="space-y-3 rounded-lg bg-muted p-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm font-medium">{turn.weightTons !== null ? `Carga: ${formatCapacityTons(turn.weightTons)}` : "Carga sin peso registrado"}</p>
        {pending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
        <Button type="button" variant="outline" className={cn(BTN, "ml-auto")} disabled={pending} onClick={onClose}>
          Cerrar
        </Button>
      </div>

      <RestrictionNotice dates={[turn.date]} />

      <form onSubmit={onSubmit} className="space-y-1" role="search">
        <Label htmlFor={searchId} className="text-xs font-medium text-muted-foreground">
          Buscar por placa
        </Label>
        <div className="relative w-full sm:w-64">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={searchId}
            type="search"
            autoComplete="off"
            placeholder="Ej. TRN084"
            className={cn(FIELD, "pl-8 font-medium uppercase placeholder:font-normal placeholder:normal-case")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </form>

      {vehicles.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay vehículos activos.</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          Ninguna placa coincide con «{query.trim()}».
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2" aria-label="Vehículos">
          {shown.map((o) => (
            <li key={o.vehicleId}>
              <VehicleRow option={o} scheduled={scheduleWarnings[warningKey(turn.date, o.vehicleId)]} mule={muleAssignNotice(muleGroups[muleKey(turn.date, o.vehicleId)])} disabled={pending || o.state !== "fits"} onPick={() => assign(o.vehicleId)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One vehicle: plate, what is left of its capacity that day with a bar of what is used, and why it cannot be picked. */
function VehicleRow({ option: o, scheduled, mule, disabled, onPick }: { option: VehicleOption; scheduled: string | undefined; mule: string | null; disabled: boolean; onPick: () => void }) {
  const status = vehicleStatusText(o);
  const blocked = o.state !== "fits";
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      aria-label={`${blocked ? "No se puede asignar" : "Asignar"} el vehículo ${o.plate}: ${status.summary}, ${status.trips}${status.onRoad ? `, ${status.onRoad}` : ""}${status.reason ? `, ${status.reason}` : ""}${scheduled ? `, ${scheduled}` : ""}${mule ? `, ${mule}` : ""}`}
      className="flex min-h-11 w-full flex-col gap-1.5 rounded-lg border bg-card px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:bg-card motion-reduce:transition-none"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="num font-semibold">
          <PlateText plate={o.plate} />
        </span>
        <span className="num text-xs font-medium text-muted-foreground">{status.trips}</span>
      </span>
      {status.onRoad && <span className="text-xs font-medium text-brand">{status.onRoad}</span>}
      {scheduled && <span className="rounded-md bg-warn px-1.5 py-1 text-xs font-medium text-warn-foreground">{scheduled}</span>}
      {mule && <span className="text-xs font-medium text-muted-foreground">{mule}</span>}
      <span className={cn("text-xs", o.exceeded ? "font-medium text-danger-foreground" : "text-muted-foreground")}>{status.summary}</span>
      {o.capacity !== null && (
        <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <span
            className={cn("block h-full rounded-full", o.exceeded ? "bg-danger-foreground" : "bg-brand")}
            style={{ width: `${Math.min(100, Math.round(o.usedRatio * 100))}%` }}
          />
        </span>
      )}
      {status.reason && (
        <span className={cn("inline-flex items-center gap-1 text-xs font-medium", o.state === "short" ? "text-danger-foreground" : "text-muted-foreground")}>
          <AlertTriangle className="size-3.5" aria-hidden />
          {status.reason}
        </span>
      )}
      {!blocked && (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-ok-foreground">
          <CircleCheck className="size-3.5" aria-hidden />
          Capacidad suficiente
        </span>
      )}
    </button>
  );
}
