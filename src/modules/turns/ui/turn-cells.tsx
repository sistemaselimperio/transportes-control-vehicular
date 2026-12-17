import { PlateText } from "@/components/app/plate-text";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { formatDuration } from "../domain/remission";
import { lugarSummary } from "../domain/turn-stops";
import type { TurnView } from "../domain/turn-board";
import { formatBogotaClock } from "../domain/turn-window";
import { originLabel } from "./turn-view-model";

/** The remission number, or what an old request had instead. */
export function remissionText(turn: TurnView): string {
  return turn.remissionNumber ?? turn.product ?? "Sin remisión";
}

/**
 * The "Lugar" of a request: its first stop numbered and how many more follow ("1. Finca La Y" "+2 paradas").
 * With `withAddress` a company point also shows its address under its label.
 */
export function LugarText({ turn, withAddress = false }: { turn: TurnView; withAddress?: boolean }) {
  const { primary, secondary, extraLabel } = lugarSummary(turn.stops);
  return (
    <>
      <span className="whitespace-pre-line">{primary || turn.destination}</span>
      {withAddress && secondary && <span className="mt-0.5 line-clamp-2 block text-xs whitespace-pre-line text-muted-foreground">{secondary}</span>}
      {extraLabel && <span className="ml-1.5 inline-block rounded-full bg-muted px-1.5 py-0.5 align-middle text-[0.7rem] leading-none font-semibold text-muted-foreground">{extraLabel}</span>}
    </>
  );
}

/** The weight of the whole request: the sum of its active stops. */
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

/** "Día antes" / "Mismo día": the window the request was made in. */
export function OriginBadge({ origin }: { origin: TurnView["origin"] }) {
  return (
    <span className={origin === "anticipada" ? "inline-block rounded-full bg-brand-soft px-1.5 py-0.5 text-[0.7rem] leading-none font-semibold whitespace-nowrap text-foreground" : "inline-block rounded-full bg-muted px-1.5 py-0.5 text-[0.7rem] leading-none font-semibold whitespace-nowrap text-muted-foreground"}>
      {originLabel(origin)}
    </span>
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
