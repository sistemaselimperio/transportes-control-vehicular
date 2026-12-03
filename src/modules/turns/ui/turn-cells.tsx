import { PlateText } from "@/components/app/plate-text";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { formatDuration } from "../domain/remission";
import type { TurnView } from "../domain/turn-board";
import { formatBogotaClock } from "../domain/turn-window";

/** The remission number, or what an old request had instead. */
export function remissionText(turn: TurnView): string {
  return turn.remissionNumber ?? turn.product ?? "Sin remisión";
}

export function WeightText({ turn }: { turn: TurnView }) {
  return turn.weightTons === null ? <span className="text-muted-foreground">—</span> : <span className="num">{formatCapacityTons(turn.weightTons)}</span>;
}

export function PlateOrDash({ turn }: { turn: TurnView }) {
  return turn.plate ? (
    <span className="num font-semibold">
      <PlateText plate={turn.plate} />
    </span>
  ) : (
    <span className="text-muted-foreground">Sin carro</span>
  );
}

export function OwnMarker() {
  return <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[0.7rem] leading-none font-semibold text-foreground">Tú</span>;
}

/** Who asked, and the "Tú" marker on her own requests. */
export function WhoText({ turn, marker }: { turn: TurnView; marker: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span>{turn.createdByName ?? "—"}</span>
      {marker && turn.isOwn && <OwnMarker />}
    </span>
  );
}

export function EstimatedText({ turn }: { turn: TurnView }) {
  return turn.estimatedDurationMinutes === null ? <span className="text-muted-foreground">—</span> : <span className="num">{formatDuration(turn.estimatedDurationMinutes)}</span>;
}

/** "Salió 7:30 a. m." and "Llegó 9:10 a. m." as they happen. */
export function TripTimes({ turn }: { turn: TurnView }) {
  if (!turn.departedAt && !turn.arrivedAt) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="num flex flex-col leading-tight">
      {turn.departedAt && <span>Salió {formatBogotaClock(turn.departedAt)}</span>}
      {turn.arrivedAt && <span>Llegó {formatBogotaClock(turn.arrivedAt)}</span>}
    </span>
  );
}
