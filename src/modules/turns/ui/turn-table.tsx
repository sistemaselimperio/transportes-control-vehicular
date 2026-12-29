import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/modules/shared/domain/dates";
import type { TurnView } from "../domain/turn-board";
import { LugarText, OriginBadge, OwnMarker, PlateOrDash, remissionText, WeightText, WhoText } from "./turn-cells";
import { TurnStatusBadge } from "./turn-status-badge";

const TH = "px-3 py-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";
const TD = "px-3 py-2.5 align-middle";
const OWN_ROW = "bg-brand-soft/40";

/**
 * The requests of the day. From `md` a real table with column headers; on phones compact stacked rows of
 * two lines separated by dividers (no cards). The admin variant adds duration and trip times and opens a
 * request on click; the enturner variant highlights her own rows. `action` is the last cell of each row.
 * `showDate` adds the date of each request, for a range of several days.
 */
export function TurnTable({
  turns,
  variant,
  onOpen,
  action,
  showDate = false,
  note,
}: {
  turns: readonly TurnView[];
  variant: "admin" | "enturner";
  /** Admin: the row opens the request panel. */
  onOpen?: (turn: TurnView) => void;
  action?: (turn: TurnView) => ReactNode;
  showDate?: boolean;
  /** An extra line under the place of a row (what a search matched). */
  note?: (turn: TurnView) => ReactNode;
}) {
  const admin = variant === "admin";
  const own = (turn: TurnView) => !admin && turn.isOwn;
  const open = (turn: TurnView) => onOpen?.(turn);
  const rowLabel = (turn: TurnView) => `Solicitud ${remissionText(turn)} · ${turn.destination}`;

  return (
    <>
      <ul aria-label="Solicitudes" className="divide-y rounded-xl border bg-card md:hidden">
        {turns.map((turn) => (
          <li key={turn.id} className={cn("flex items-center gap-2 pr-2", own(turn) && OWN_ROW)}>
            <div className="min-w-0 flex-1">
              {/* The text area is the control that opens the panel; without one the row is plain text. */}
              {onOpen ? (
                <button type="button" onClick={() => open(turn)} aria-label={`Abrir ${rowLabel(turn)}`} className="block min-h-14 w-full space-y-1 px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
                  <MobileLines turn={turn} marker={!admin} showDate={showDate} note={note?.(turn)} />
                </button>
              ) : (
                <div className="min-h-14 space-y-1 px-3 py-2.5">
                  <MobileLines turn={turn} marker={!admin} showDate={showDate} note={note?.(turn)} />
                </div>
              )}
            </div>
            {action?.(turn)}
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Solicitudes</caption>
          <thead className="border-b bg-muted/50">
            <tr>
              {showDate && <th scope="col" className={TH}>Fecha</th>}
              <th scope="col" className={TH}>Remisión</th>
              <th scope="col" className={TH}>Lugar</th>
              <th scope="col" className={TH}>Peso</th>
              <th scope="col" className={TH}>Estado</th>
              <th scope="col" className={TH}>Carro</th>
              <th scope="col" className={TH}>Quién</th>
              <th scope="col" className={TH}>
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {turns.map((turn) => (
              <tr key={turn.id} onClick={onOpen ? () => open(turn) : undefined} className={cn(onOpen && "cursor-pointer hover:bg-muted/50", own(turn) && OWN_ROW)}>
                {showDate && <td className={cn(TD, "whitespace-nowrap text-muted-foreground")}>{formatShortDate(turn.date)}</td>}
                <td className={cn(TD, "whitespace-nowrap font-semibold")}>
                  {onOpen ? (
                    <button type="button" onClick={(e) => { e.stopPropagation(); open(turn); }} aria-label={`Abrir ${rowLabel(turn)}`} className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                      {remissionText(turn)}
                    </button>
                  ) : (
                    remissionText(turn)
                  )}
                </td>
                <td className={cn(TD, "max-w-64 min-w-40 whitespace-pre-line break-words")}>
                  <LugarText turn={turn} withAddress />
                  {note?.(turn)}
                  {turn.notes && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{turn.notes}</span>}
                </td>
                <td className={cn(TD, "whitespace-nowrap")}><WeightText turn={turn} /></td>
                <td className={TD}>
                  <span className="inline-flex flex-col items-center gap-1">
                    <TurnStatusBadge status={turn.status} />
                    <OriginBadge origin={turn.origin} />
                  </span>
                </td>
                <td className={cn(TD, "whitespace-nowrap")}><PlateOrDash turn={turn} /></td>
                <td className={TD}><WhoText turn={turn} marker={!admin} /></td>
                <td className={cn(TD, "text-right whitespace-nowrap")} onClick={(e) => e.stopPropagation()}>
                  {action?.(turn)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MobileLines({ turn, marker, showDate, note }: { turn: TurnView; marker: boolean; showDate: boolean; note?: ReactNode }) {
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {showDate && <span className="text-muted-foreground">{formatShortDate(turn.date)}</span>}
        <span className="font-semibold">{remissionText(turn)}</span>
        {marker && turn.isOwn && <OwnMarker />}
        <span className="ml-auto flex items-center gap-1.5">
          <OriginBadge origin={turn.origin} />
          <TurnStatusBadge status={turn.status} />
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
        <span className="min-w-0 break-words"><LugarText turn={turn} /></span>
        <span aria-hidden>·</span>
        <WeightText turn={turn} />
        <span aria-hidden>·</span>
        <PlateOrDash turn={turn} />
      </span>
      {turn.notes && <span className="line-clamp-2 block text-xs break-words text-muted-foreground">{turn.notes}</span>}
      {note}
    </>
  );
}
