"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, FileText, Flag, Loader2, Pencil, Trash2, Truck, X, XCircle, Route } from "lucide-react";
import { PlateText } from "@/components/app/plate-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import {
  arriveTurnAction,
  assignTurnAction,
  cancelTurnAction,
  deleteTurnAction,
  departTurnAction,
  notFulfilledTurnAction,
  updateTurnAction,
} from "../application/turn-actions";
import { MIN_DURATION_MINUTES, PLACE_MAX } from "../application/turn-schemas";
import { suggestVehicles, type SuggestionVehicle } from "../domain/assignment-suggestions";
import { MAX_DURATION_MINUTES } from "../domain/duration-estimate";
import { formatDuration, tonsToKg } from "../domain/remission";
import type { TurnView } from "../domain/turn-board";
import { NOT_FULFILLED_REASON_MAX, STATUS_LABELS, type TurnStatus } from "../domain/turn-status";
import { formatBogotaClock, formatBogotaTime } from "../domain/turn-window";
import { AddressInput } from "./address-input";
import { PlatePicker, type Vehicle } from "./plate-picker";
import { useTurnAction } from "./use-turn-action";

const FIELD = "h-10 md:h-9";

const BADGE_STYLES: Record<TurnStatus, string> = {
  pendiente: "bg-muted text-muted-foreground",
  asignado: "bg-primary/10 text-primary",
  en_camino: "bg-amber-100 text-amber-900",
  cumplido: "bg-emerald-100 text-emerald-900",
  no_cumplido: "bg-destructive-soft text-destructive",
  cancelado: "bg-muted text-muted-foreground",
};

function StatusBadge({ status }: { status: TurnStatus }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_STYLES[status]}`}>{STATUS_LABELS[status]}</span>;
}

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="w-full rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
      {error}
    </p>
  );
}

/** Inline form to change remission, address, weight and hour of a request. */
function EditForm({
  turn,
  addresses,
  onDone,
  onClose,
}: {
  turn: TurnView;
  addresses: readonly string[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const { run, pending, error } = useTurnAction(onDone);
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2 rounded-lg bg-muted p-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => updateTurnAction(turn.id, fd), onClose);
      }}
    >
      <label className="w-32 text-xs text-muted-foreground">
        Remisión
        <Input name="remissionNumber" className={FIELD} defaultValue={turn.remissionNumber ?? ""} maxLength={40} autoComplete="off" />
      </label>
      <label className="min-w-40 flex-1 text-xs text-muted-foreground">
        Lugar
        <AddressInput name="destination" className={FIELD} addresses={addresses} defaultValue={turn.destination} maxLength={PLACE_MAX} required />
      </label>
      <label className="w-28 text-xs text-muted-foreground">
        Peso (kg)
        <Input
          name="weightKg"
          className={FIELD}
          inputMode="decimal"
          defaultValue={turn.weightTons === null ? "" : String(tonsToKg(turn.weightTons))}
          required
          autoComplete="off"
        />
      </label>
      <label className="w-28 text-xs text-muted-foreground">
        Hora (opcional)
        <Input name="neededTime" type="time" className={FIELD} defaultValue={turn.neededAt ? formatBogotaTime(turn.neededAt) : ""} />
      </label>
      <Button type="submit" className="h-11 px-3 md:h-9" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Guardar
      </Button>
      <Button type="button" variant="outline" className="h-11 px-3 md:h-9" disabled={pending} onClick={onClose}>
        Cerrar
      </Button>
      <ErrorLine error={error} />
    </form>
  );
}

/**
 * Inline vehicle chooser for the admin: the vehicles that can carry the load, free ones first, with the
 * expected duration of the trip (the usual one for the address, adjustable). Picking a busy or a too small
 * vehicle is allowed: the server only warns.
 */
function AssignPanel({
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
    <div className="w-full space-y-3 rounded-lg bg-muted p-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-44 text-xs text-muted-foreground">
          Duración estimada (min)
          <Input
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
        </label>
        <p className="pb-2 text-xs text-muted-foreground">
          Habitual para este lugar: {formatDuration(turn.suggestedDurationMinutes)}
          {turn.weightTons !== null && <> · Carga: {formatCapacityTons(turn.weightTons)}</>}
        </p>
        {pending && <Loader2 className="mb-2 animate-spin" aria-hidden />}
        <Button type="button" variant="outline" className="ml-auto h-11 px-3 md:h-9" disabled={pending} onClick={onClose}>
          Cerrar
        </Button>
      </div>
      {!durationValid && (
        <p role="alert" className="text-xs text-destructive">
          La duración debe estar entre {MIN_DURATION_MINUTES} minutos y 24 horas; se usará {formatDuration(durationMinutes)}.
        </p>
      )}

      {suggestions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay vehículos activos con capacidad registrada.</p>
      ) : (
        <ul className="grid gap-1 sm:grid-cols-2" aria-label="Vehículos sugeridos">
          {suggestions.map((s) => (
            <li key={s.vehicleId}>
              <button
                type="button"
                disabled={pending}
                onClick={() => assign(s.vehicleId)}
                className="flex min-h-11 w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border bg-card px-3 py-2 text-left text-sm hover:bg-accent disabled:opacity-60"
              >
                <span className="num font-semibold">
                  <PlateText plate={s.plate} />
                </span>
                <span className="num text-muted-foreground">{formatCapacityTons(s.capacity)}</span>
                {s.busyUntil ? (
                  <span className="text-xs font-medium text-amber-800">ocupado hasta {formatBogotaClock(s.busyUntil)}</span>
                ) : (
                  <span className="text-xs font-medium text-emerald-800">libre</span>
                )}
                {s.insufficientCapacity && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                    <AlertTriangle className="size-3" aria-hidden />
                    capacidad menor al peso
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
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
      <ErrorLine error={error} />
    </div>
  );
}

/** Inline short reason to mark a request as not fulfilled. */
function NotFulfilledPanel({ turn, onDone, onClose }: { turn: TurnView; onDone: (message: string) => void; onClose: () => void }) {
  const { run, pending, error } = useTurnAction(onDone);
  const [reason, setReason] = useState("");
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2 rounded-lg bg-muted p-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => notFulfilledTurnAction(turn.id, reason), onClose);
      }}
    >
      <label className="min-w-48 flex-1 text-xs text-muted-foreground">
        Motivo por el que no se cumplió
        <Input className={FIELD} value={reason} maxLength={NOT_FULFILLED_REASON_MAX} required autoComplete="off" onChange={(e) => setReason(e.target.value)} />
      </label>
      <Button type="submit" variant="destructive" className="h-11 px-3 md:h-9" disabled={pending || reason.trim() === ""}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Marcar no cumplido
      </Button>
      <Button type="button" variant="outline" className="h-11 px-3 md:h-9" disabled={pending} onClick={onClose}>
        Cerrar
      </Button>
      <ErrorLine error={error} />
    </form>
  );
}

type Panel = "edit" | "assign" | "notFulfilled" | "delete" | null;

function TurnItem({
  turn,
  turns,
  vehicles,
  addresses,
  onDone,
}: {
  turn: TurnView;
  turns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  addresses: readonly string[];
  onDone: (message: string) => void;
}) {
  const { run, pending, error } = useTurnAction(onDone);
  const [panel, setPanel] = useState<Panel>(null);
  const toggle = (next: Exclude<Panel, null>) => setPanel((current) => (current === next ? null : next));
  const hasControls =
    turn.canEdit || turn.canAssign || turn.canCancel || turn.canDelete || turn.canDepart || turn.canArrive || turn.canMarkNotFulfilled;
  const label = `${turn.remissionNumber ?? turn.product ?? "sin remisión"} · ${turn.destination}`;
  const btn = "h-11 px-3 md:h-9";

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-3">
      <span className="num w-24 shrink-0 text-lg font-semibold tabular-nums">{turn.neededAt ? formatBogotaClock(turn.neededAt) : <span className="text-base font-medium text-muted-foreground">Sin hora</span>}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{turn.destination}</p>
        <p className="truncate text-sm text-muted-foreground">
          {turn.remissionNumber ? <>Remisión {turn.remissionNumber}</> : turn.product ? turn.product : "Sin remisión"}
          {turn.weightTons !== null && <> · {formatCapacityTons(turn.weightTons)}</>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="num font-semibold">{turn.plate ? <PlateText plate={turn.plate} /> : <span className="text-muted-foreground">Sin vehículo</span>}</p>
        <StatusBadge status={turn.status} />
      </div>
      <p className="num w-full text-xs text-muted-foreground sm:w-auto">
        {turn.createdByName ?? "—"} · {formatBogotaClock(turn.createdAt)}
        {turn.estimatedDurationMinutes !== null && (turn.status === "asignado" || turn.status === "en_camino") && (
          <> · Duración estimada {formatDuration(turn.estimatedDurationMinutes)}</>
        )}
        {turn.departedAt && <> · Salió {formatBogotaClock(turn.departedAt)}</>}
        {turn.arrivedAt && <> · Llegó {formatBogotaClock(turn.arrivedAt)}</>}
      </p>
      {turn.notFulfilledReason && <p className="w-full text-sm text-destructive">No cumplido: {turn.notFulfilledReason}</p>}
      {(hasControls || turn.canViewFile) && (
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {turn.canViewFile && (
            <a
              href={`/api/enturnamientos/${turn.id}/archivo`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", className: btn })}
              aria-label={`Ver la remisión ${label}`}
            >
              <FileText aria-hidden />
              Remisión
            </a>
          )}
          {turn.canAssign && (
            <Button variant="outline" className={btn} disabled={pending} onClick={() => toggle("assign")} aria-label={`${turn.vehicleId === null ? "Asignar vehículo a" : "Cambiar el vehículo de"} la solicitud ${label}`}>
              <Truck aria-hidden />
              {turn.vehicleId === null ? "Asignar" : "Cambiar"}
            </Button>
          )}
          {turn.canAssign && turn.status === "asignado" && (
            <Button
              variant="outline"
              className={btn}
              disabled={pending}
              onClick={() => run(() => assignTurnAction(turn.id, { vehicleId: null }))}
              aria-label={`Quitar el vehículo de la solicitud ${label}`}
            >
              Quitar vehículo
            </Button>
          )}
          {turn.canDepart && (
            <Button variant="outline" className={btn} disabled={pending} onClick={() => run(() => departTurnAction(turn.id))} aria-label={`Marcar la salida de la solicitud ${label}`}>
              <Route aria-hidden />
              Salió
            </Button>
          )}
          {turn.canArrive && (
            <Button variant="outline" className={btn} disabled={pending} onClick={() => run(() => arriveTurnAction(turn.id))} aria-label={`Marcar la llegada de la solicitud ${label}`}>
              <Flag aria-hidden />
              Llegó
            </Button>
          )}
          {turn.canMarkNotFulfilled && (
            <Button variant="outline" className={`${btn} text-destructive`} disabled={pending} onClick={() => toggle("notFulfilled")} aria-label={`Marcar como no cumplida la solicitud ${label}`}>
              <XCircle aria-hidden />
              No cumplido
            </Button>
          )}
          {turn.canEdit && (
            <Button variant="outline" className={btn} disabled={pending} onClick={() => toggle("edit")} aria-label={`Editar la solicitud ${label}`}>
              <Pencil aria-hidden />
              Editar
            </Button>
          )}
          {turn.canCancel && (
            <Button variant="destructive" className={btn} disabled={pending} onClick={() => run(() => cancelTurnAction(turn.id))} aria-label={`Cancelar la solicitud ${label}`}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <X aria-hidden />}
              Cancelar
            </Button>
          )}
          {turn.canDelete && panel !== "delete" && (
            <Button
              variant="outline"
              className={`${btn} text-destructive`}
              disabled={pending}
              onClick={() => setPanel("delete")}
              aria-label={`Borrar la solicitud ${label}`}
              title="Borrar elimina la solicitud sin dejar rastro; Cancelar deja registro."
            >
              <Trash2 aria-hidden />
              Borrar
            </Button>
          )}
        </div>
      )}
      {panel === "edit" && turn.canEdit && <EditForm turn={turn} addresses={addresses} onDone={onDone} onClose={() => setPanel(null)} />}
      {panel === "assign" && turn.canAssign && (
        <AssignPanel turn={turn} turns={turns} vehicles={vehicles} onDone={onDone} onClose={() => setPanel(null)} />
      )}
      {panel === "notFulfilled" && turn.canMarkNotFulfilled && <NotFulfilledPanel turn={turn} onDone={onDone} onClose={() => setPanel(null)} />}
      {turn.canDelete && panel === "delete" && (
        <div
          role="alertdialog"
          aria-label={`Confirmar el borrado de la solicitud ${label}`}
          className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-destructive-soft p-2 text-sm"
        >
          <p className="mr-auto text-destructive">¿Borrar definitivamente? No deja rastro; Cancelar sí deja registro.</p>
          <Button variant="destructive" className={btn} disabled={pending} onClick={() => run(() => deleteTurnAction(turn.id))}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
            Confirmar
          </Button>
          <Button variant="outline" className={btn} disabled={pending} onClick={() => setPanel(null)}>
            No
          </Button>
        </div>
      )}
      <ErrorLine error={error} />
    </li>
  );
}

/** All the requests of the day by needed hour, with the vehicle assigned (or none) and their status. */
export function TurnQueue({
  turns,
  vehicles,
  addresses,
  onDone,
}: {
  turns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  addresses: readonly string[];
  onDone: (message: string) => void;
}) {
  if (turns.length === 0) {
    return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Aún no hay solicitudes.</p>;
  }
  return (
    <ol className="space-y-2" aria-label="Solicitudes del día">
      {turns.map((turn) => (
        <TurnItem key={turn.id} turn={turn} turns={turns} vehicles={vehicles} addresses={addresses} onDone={onDone} />
      ))}
    </ol>
  );
}
