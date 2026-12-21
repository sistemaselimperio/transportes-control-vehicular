"use client";

import { CalendarX, MapPinned } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { TabBar } from "@/components/app/tab-bar";
import type { ClientAlert } from "../domain/client-alerts";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { CompanyPointRow } from "../domain/company-point";
import type { EnturnOption } from "../domain/enturn-options";
import type { JornadaHours } from "../domain/jornada-hours";
import type { TurnBoard, TurnDayRow, TurnView } from "../domain/turn-board";
import { isMultiDay, rangeHref, type TurnRange } from "../domain/turn-range";
import { TURNS_VIEW_LABELS, TURNS_VIEW_PARAM, TURNS_VIEWS, type TurnsViewKey } from "../domain/turns-view";
import { AdminTurnBoard } from "./admin-turn-board";
import { ClientAlerts } from "./client-alerts";
import { EnturnDialog } from "./enturn-dialog";
import { EnturnerTurnBoard } from "./enturner-board";
import { JornadaBar } from "./jornada-bar";
import { PlaceFilter } from "./place-filter";
import { RangePicker } from "./range-picker";
import type { CatalogClient } from "./stop-draft";
import { TurnToaster } from "./turn-toaster";
import { Button } from "@/components/ui/button";
import { TurnEmpty } from "./turn-empty";
import { BTN } from "./turn-styles";
import { ALL_PLACES, filterByPlace, filterByWeight, parseTonsBound, placeGroups, tomorrowStripText } from "./turn-view-model";
import { WeightFilter } from "./weight-filter";

/**
 * Enturnamientos page. Two views over the same URL, decided by the flags in the board: the admin
 * (coordinator) gets the jornada bar, status filters and the side panel; the enturner gets the Enturnar
 * dialog and the table with her own rows marked. Both show the requests of a from–to range, filterable by
 * place; the jornada controls act on the chosen day, or on today when the range spans several days.
 */
export function TurnsView({
  range,
  today,
  board,
  turns,
  vehicles,
  addresses,
  requiresClientLocation,
  requiresCompanyPoint,
  canManagePoints,
  clients,
  points,
  defaultHours,
  reception,
  enturnOptions,
  defaultEnturnDate,
  tomorrow,
  now,
  alerts,
  initialView,
}: {
  range: TurnRange;
  today: string;
  /** The request instant: the status of the windows is read at it. */
  now: Date;
  board: TurnBoard;
  turns: TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  addresses: readonly string[];
  /** The session user must link every stop to a client and finca of the catalog. */
  requiresClientLocation: boolean;
  /** The session user must link every stop to a company point. */
  requiresCompanyPoint: boolean;
  /** Sees the Puntos page: administers the turns or must pick a point. */
  canManagePoints: boolean;
  /** The catalog for the stop pickers; empty for whoever never needs it. */
  clients: readonly CatalogClient[];
  /** The company points for the stop pickers; empty for whoever never needs them. */
  points: readonly CompanyPointRow[];
  defaultHours: JornadaHours;
  /** Today's jornada and the next working day's: what the admin bar shows and edits, whatever date the range shows. */
  reception: { todayDay: TurnDayRow | null; nextDay: TurnDayRow | null };
  /** The jornadas the user may enturn on right now, the next one first. */
  enturnOptions: readonly EnturnOption[];
  defaultEnturnDate: string;
  /** The next jornada and how many anticipadas it already has; null when it does not exist. */
  tomorrow: { date: string; count: number } | null;
  /** Clients without a recent arrival; `null` (no "Alertas" view at all) for everyone but the dispatcher. */
  alerts: readonly ClientAlert[] | null;
  initialView: TurnsViewKey;
}) {
  const { day, canManage } = board;
  const [view, setView] = useState<TurnsViewKey>(alerts ? initialView : "solicitudes");
  function selectView(next: TurnsViewKey) {
    setView(next);
    // Keep the URL in step (range and all) without a server round trip: the data is already here.
    const url = new URL(window.location.href);
    if (next === "solicitudes") url.searchParams.delete(TURNS_VIEW_PARAM);
    else url.searchParams.set(TURNS_VIEW_PARAM, next);
    window.history.replaceState(null, "", url);
  }
  const multiDay = isMultiDay(range);
  const [place, setPlace] = useState(ALL_PLACES);
  const groups = useMemo(() => placeGroups(turns), [turns]);
  // A place that no longer has requests (another range, a deleted request) falls back to all of them.
  const activePlace = place !== ALL_PLACES && filterByPlace(turns, place).length === 0 ? ALL_PLACES : place;
  const [minWeight, setMinWeight] = useState("");
  const [maxWeight, setMaxWeight] = useState("");
  const min = parseTonsBound(minWeight);
  const max = parseTonsBound(maxWeight);
  // Bounds typed the wrong way round still mean the same range.
  const bounds = min !== null && max !== null && min > max ? { min: max, max: min } : { min, max };
  const shown = filterByWeight(filterByPlace(turns, activePlace), bounds);
  const filtering = activePlace !== ALL_PLACES || bounds.min !== null || bounds.max !== null;
  function clearFilters() {
    setPlace(ALL_PLACES);
    setMinWeight("");
    setMaxWeight("");
  }
  const noJornada = !multiDay && !day;
  const enturn = { reception, now, today, options: enturnOptions, defaultDate: defaultEnturnDate, addresses, requireLocation: requiresClientLocation, requirePoint: requiresCompanyPoint, clients, points };
  // The strip is for looking ahead: it is not shown while the range already includes that day.
  const showTomorrow = tomorrow !== null && !(range.from <= tomorrow.date && tomorrow.date <= range.to);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Enturnamientos"
        description="Solicitudes: un vehículo con una o varias paradas (remisión, lugar y peso). Se puede solicitar solo mientras se reciben pedidos; Leidy asigna el vehículo y registra la salida y la llegada."
        actions={
          canManagePoints ? (
            <Link href="/enturnamientos/puntos" className="inline-flex h-11 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9">
              <MapPinned className="size-4" aria-hidden />
              Puntos
            </Link>
          ) : undefined
        }
      />

      {alerts && (
        <TabBar
          label="Vistas de enturnamientos"
          items={TURNS_VIEWS.map((key) => ({ key, label: TURNS_VIEW_LABELS[key], count: key === "alertas" ? alerts.length : undefined }))}
          active={view}
          onSelect={selectView}
          idPrefix="turns-view"
          panelId="turns-view-panel"
        />
      )}

      {alerts && view === "alertas" ? (
        <div role="tabpanel" id="turns-view-panel" aria-labelledby="turns-view-alertas">
          <ClientAlerts alerts={alerts} />
        </div>
      ) : (
        <div role={alerts ? "tabpanel" : undefined} id={alerts ? "turns-view-panel" : undefined} aria-labelledby={alerts ? "turns-view-solicitudes" : undefined} className="space-y-5">
        {canManage ? (
          <JornadaBar range={range} today={today} now={now} todayDay={reception.todayDay} nextDay={reception.nextDay} defaultHours={defaultHours} action={<EnturnDialog {...enturn} />} />
        ) : (
          <div className="space-y-4">
            <EnturnDialog {...enturn} large showStatus />
            <RangePicker range={range} today={today} />
          </div>
        )}

        {showTomorrow && tomorrow && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border bg-card px-4 py-2.5 text-sm">
            <span className="font-medium">{tomorrowStripText(tomorrow, today)}</span>
            <Link href={rangeHref({ from: tomorrow.date, to: tomorrow.date }, today)} className="font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
              Ver
            </Link>
          </div>
        )}

        {!noJornada && turns.length > 0 && (
          <div className="flex flex-wrap items-end gap-3">
            <PlaceFilter groups={groups} value={activePlace} onChange={setPlace} />
            <WeightFilter min={minWeight} max={maxWeight} onMinChange={setMinWeight} onMaxChange={setMaxWeight} />
            {filtering && (
              <Button variant="ghost" className={BTN} onClick={clearFilters}>
                Quitar filtros
              </Button>
            )}
          </div>
        )}

        {noJornada ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center">
            <CalendarX className="size-6 text-muted-foreground" aria-hidden />
            <p className="font-medium">No hay horario de pedidos para esta fecha</p>
            <p className="text-sm text-muted-foreground">{canManage ? "Defina el horario para recibir solicitudes." : "Cuando se defina el horario podrás hacer solicitudes."}</p>
          </div>
        ) : turns.length > 0 && shown.length === 0 ? (
          <TurnEmpty
            title="Ninguna solicitud con estos filtros"
            hint="Cambia el lugar o el peso para ver más."
            action={
              <Button variant="outline" className={BTN} onClick={clearFilters}>
                Quitar filtros
              </Button>
            }
          />
        ) : canManage ? (
          <AdminTurnBoard turns={shown} allTurns={turns} vehicles={vehicles} addresses={addresses} clients={clients} points={points} showDate={multiDay} />
        ) : (
          <EnturnerTurnBoard turns={shown} addresses={addresses} clients={clients} points={points} showDate={multiDay} />
        )}

        </div>
      )}

      <TurnToaster />
    </div>
  );
}
