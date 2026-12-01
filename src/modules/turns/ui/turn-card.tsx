import { FileText, MapPin, Scale, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { PlateText } from "@/components/app/plate-text";
import { cn } from "@/lib/utils";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { formatDuration } from "../domain/remission";
import type { TurnView } from "../domain/turn-board";
import { formatBogotaClock } from "../domain/turn-window";
import { TurnStatusBadge } from "./turn-status-badge";
import { hourLabel } from "./turn-view-model";

/** Presentational card of one request: hour, place, load, remission, who asked and the vehicle. Actions and panels come as slots. */
export function TurnCard({ turn, label, actions, panels }: { turn: TurnView; label: string; actions?: ReactNode; panels?: ReactNode }) {
  const onRoad = turn.status === "asignado" || turn.status === "en_camino";
  const trail = [
    turn.estimatedDurationMinutes !== null && onRoad ? `Duración estimada ${formatDuration(turn.estimatedDurationMinutes)}` : null,
    turn.departedAt ? `Salió ${formatBogotaClock(turn.departedAt)}` : null,
    turn.arrivedAt ? `Llegó ${formatBogotaClock(turn.arrivedAt)}` : null,
  ].filter((part): part is string => part !== null);

  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <p className={cn("num text-xl leading-tight font-semibold", !turn.neededAt && "text-base font-medium text-muted-foreground")}>{hourLabel(turn.neededAt)}</p>
        <TurnStatusBadge status={turn.status} />
      </div>

      <div className="min-w-0 space-y-1.5">
        <p className="flex items-start gap-1.5 font-semibold break-words">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="whitespace-pre-line">{turn.destination}</span>
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {turn.weightTons !== null && (
            <span className="inline-flex items-center gap-1">
              <Scale className="size-3.5" aria-hidden />
              <span className="num">{formatCapacityTons(turn.weightTons)}</span>
            </span>
          )}
          {turn.canViewFile ? (
            <a
              href={`/api/enturnamientos/${turn.id}/archivo`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/70 md:min-h-0"
              aria-label={`Ver la remisión ${label}`}
            >
              <FileText aria-hidden />
              {turn.remissionNumber ? `Remisión ${turn.remissionNumber}` : "Ver remisión"}
            </a>
          ) : (
            <span>{turn.remissionNumber ? `Remisión ${turn.remissionNumber}` : (turn.product ?? "Sin remisión")}</span>
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="num font-semibold">{turn.plate ? <PlateText plate={turn.plate} /> : <span className="font-sans text-sm font-normal text-muted-foreground">Sin vehículo</span>}</p>
        <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <UserRound className="size-3.5" aria-hidden />
          <span>
            {turn.createdByName ?? "—"} · <span className="num">{formatBogotaClock(turn.createdAt)}</span>
          </span>
        </p>
      </div>
      {trail.length > 0 && <p className="num text-xs text-muted-foreground">{trail.join(" · ")}</p>}
      {turn.notFulfilledReason && <p className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">No cumplido: {turn.notFulfilledReason}</p>}

      {actions && <div className="border-t pt-3">{actions}</div>}
      {panels}
    </li>
  );
}
