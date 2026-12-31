"use client";

import { CalendarX, MapPinned } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { LoadScheduleData } from "../application/load-schedule-queries";
import type { MuleData } from "../application/mule-allotment-queries";
import type { MuleGroup } from "../domain/mule-allotment";
import { restrictedDates, type RestrictionData } from "../domain/cargo-restriction";
import type { TurnSearchData } from "../application/turn-search";
import { PageHeader } from "@/components/app/page-header";
import { TabBar } from "@/components/app/tab-bar";
import type { ClientAlert } from "../domain/client-alerts";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { CompanyPointRow } from "../domain/company-point";
import type { EnturnOption } from "../domain/enturn-options";
import type { JornadaHours } from "../domain/jornada-hours";
import type { TurnBoard, TurnDayRow, TurnView } from "../domain/turn-board";
import { isMultiDay, rangeHref, type TurnRange } from "../domain/turn-range";
import { TURN_SEARCH_LIMIT } from "../domain/turn-search";
import { TURNS_VIEW_LABELS, TURNS_VIEW_PARAM, turnsViews, type TurnsViewKey } from "../domain/turns-view";
import { AdminTurnBoard } from "./admin-turn-board";
import { RestrictionNotice, RestrictionProvider, RestrictionReview } from "./cargo-restriction";
import { ClientAlerts } from "./client-alerts";
import { EnturnDialog } from "./enturn-dialog";
import { EnturnerTurnBoard } from "./enturner-board";
import { JornadaBar } from "./jornada-bar";
import { LoadScheduleBoard } from "./load-schedule-board";
import { pendingTotal } from "./load-schedule-view-model";
import { MuleBoard } from "./mule-board";
import { PlaceFilter } from "./place-filter";
import { PlateFilter } from "./plate-filter";
import { RangePicker } from "./range-picker";
import type { CatalogClient } from "./stop-draft";
import { TurnToaster } from "./turn-toaster";
import { Button } from "@/components/ui/button";
import { TurnEmpty } from "./turn-empty";
import { TurnSearchBox } from "./turn-search-box";
import { filterByPlate, plateOptions } from "./turn-search-state";
import { useTurnSearch } from "./use-turn-search";
import { BTN } from "./turn-styles";
import { ALL_PLACES, filterByPlace, filterByWeight, parseTonsBound, placeGroups, tomorrowStripText } from "./turn-view-model";
import { WeightFilter } from "./weight-filter";

/**
 * Enturnamientos page. The tabs (requests, client alerts, loading schedule, mulas) share the URL. In the requests the admin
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
  search,
  schedule,
  scheduleWarnings,
  mules,
  muleGroups,
  restrictions,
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
  /** The remission search the server ran (turns admin only); its results replace the rows of the range. */
  search: TurnSearchData | null;
  /** The loading schedule; `null` (no "Programación" view) for whoever is neither the admin nor the loader. */
  schedule: LoadScheduleData | null;
  /** The scheduled-load notices of the assign panel, by date and vehicle. */
  scheduleWarnings: Readonly<Record<string, string>>;
  /** The week of mulas. */
  mules: MuleData;
  /** The mula groups behind the notices of the assign panel and the schedule. */
  muleGroups: Readonly<Record<string, MuleGroup>>;
  /** The cargo traffic restrictions of the Ministry of Transport: they warn, never block. */
  restrictions: RestrictionData;
}) {
  const { day, canManage } = board;
  const views = turnsViews({ alerts: alerts !== null, schedule: schedule !== null });
  const [view, setView] = useState<TurnsViewKey>(initialView);
  const counts: Partial<Record<TurnsViewKey, number>> = { alertas: alerts?.length, programacion: schedule?.ok ? pendingTotal(schedule.pending) : undefined };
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
  const { draft, plate, pending, type, clear, choosePlate } = useTurnSearch(search);
  // What the table lists: the matches of the search, else the requests of the range.
  const rows = search ? search.turns : turns;
  const groups = useMemo(() => placeGroups(rows), [rows]);
  // A place that no longer has requests (another range, a deleted request) falls back to all of them.
  const activePlace = place !== ALL_PLACES && filterByPlace(rows, place).length === 0 ? ALL_PLACES : place;
  const [minWeight, setMinWeight] = useState("");
  const [maxWeight, setMaxWeight] = useState("");
  // A new search (or leaving it) shows everything it found: the filters start over.
  const searchTerm = search?.query ?? "";
  const [filtersFor, setFiltersFor] = useState(searchTerm);
  if (filtersFor !== searchTerm) {
    setFiltersFor(searchTerm);
    setPlace(ALL_PLACES);
    setMinWeight("");
    setMaxWeight("");
  }
  // While searching the server applies the plate (before its cut) and offers every plate with requests.
  const plates = search ? plateOptions([...search.plates, plate || null]) : plateOptions(turns.map((t) => t.plate));
  const activePlate = plates.includes(plate) ? plate : "";
  const min = parseTonsBound(minWeight);
  const max = parseTonsBound(maxWeight);
  // Bounds typed the wrong way round still mean the same range.
  const bounds = min !== null && max !== null && min > max ? { min: max, max: min } : { min, max };
  const placed = filterByWeight(filterByPlace(rows, activePlace), bounds);
  const shown = search ? placed : filterByPlate(placed, activePlate);
  const filtering = activePlace !== ALL_PLACES || activePlate !== "" || bounds.min !== null || bounds.max !== null;
  function clearFilters() {
    setPlace(ALL_PLACES);
    setMinWeight("");
    setMaxWeight("");
    choosePlate("");
  }
  const noJornada = !multiDay && !day;
  const enturn = { reception, now, today, options: enturnOptions, defaultDate: defaultEnturnDate, addresses, requireLocation: requiresClientLocation, requirePoint: requiresCompanyPoint, clients, points };
  // The strip is for looking ahead: it is not shown while the range already includes that day.
  const showTomorrow = tomorrow !== null && !(range.from <= tomorrow.date && tomorrow.date <= range.to);

  const restricted = restrictedDates(restrictions.byDate, range);

  return (
    <RestrictionProvider data={restrictions}>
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

      <TabBar
        label="Vistas de enturnamientos"
        items={views.map((key) => ({ key, label: TURNS_VIEW_LABELS[key], count: counts[key] }))}
        active={view}
        onSelect={selectView}
        idPrefix="turns-view"
        panelId="turns-view-panel"
      />

      {view !== "alertas" && <RestrictionReview />}
      {(view === "solicitudes" || view === "programacion") && <RestrictionNotice dates={restricted} />}

      {view === "mulas" ? (
        <div role="tabpanel" id="turns-view-panel" aria-labelledby="turns-view-mulas">
          <MuleBoard data={mules} today={today} />
        </div>
      ) : alerts && view === "alertas" ? (
        <div role="tabpanel" id="turns-view-panel" aria-labelledby="turns-view-alertas">
          <ClientAlerts alerts={alerts} />
        </div>
      ) : schedule && view === "programacion" ? (
        <div role="tabpanel" id="turns-view-panel" aria-labelledby="turns-view-programacion">
          <LoadScheduleBoard data={schedule} range={range} today={today} muleGroups={muleGroups} />
        </div>
      ) : (
        <div role="tabpanel" id="turns-view-panel" aria-labelledby="turns-view-solicitudes" className="space-y-5">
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

        {canManage && <TurnSearchBox value={draft} pending={pending} onChange={type} onClear={clear} />}

        {(search || (!noJornada && turns.length > 0)) && (
          <div className="flex flex-wrap items-end gap-3">
            {canManage && <PlateFilter plates={plates} value={activePlate} onChange={choosePlate} />}
            <PlaceFilter groups={groups} value={activePlace} onChange={setPlace} />
            <WeightFilter min={minWeight} max={maxWeight} onMinChange={setMinWeight} onMaxChange={setMaxWeight} />
            {filtering && (
              <Button variant="ghost" className={BTN} onClick={clearFilters}>
                Quitar filtros
              </Button>
            )}
          </div>
        )}

        {search?.hasMore && (
          <p role="status" className="text-sm text-muted-foreground">
            Se muestran las {TURN_SEARCH_LIMIT} más recientes. Precisa la búsqueda para ver otras.
          </p>
        )}

        <div aria-busy={pending} className={pending ? "opacity-60 transition-opacity" : "transition-opacity"}>
        {search && search.turns.length === 0 ? (
          <TurnEmpty
            title={`Ninguna solicitud coincide con «${search.query}»${activePlate ? ` y la placa ${activePlate}` : ""}`}
            hint="Se buscó en todas las fechas. Prueba con otra remisión, cliente o lugar."
            action={
              activePlate ? (
                <Button variant="outline" className={BTN} onClick={clearFilters}>
                  Quitar filtros
                </Button>
              ) : undefined
            }
          />
        ) : !search && noJornada ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center">
            <CalendarX className="size-6 text-muted-foreground" aria-hidden />
            <p className="font-medium">No hay horario de pedidos para esta fecha</p>
            <p className="text-sm text-muted-foreground">{canManage ? "Defina el horario para recibir solicitudes." : "Cuando se defina el horario podrás hacer solicitudes."}</p>
          </div>
        ) : rows.length > 0 && shown.length === 0 ? (
          <TurnEmpty
            title="Ninguna solicitud con estos filtros"
            hint={canManage ? "Cambia la placa, el lugar o el peso para ver más." : "Cambia el lugar o el peso para ver más."}
            action={
              <Button variant="outline" className={BTN} onClick={clearFilters}>
                Quitar filtros
              </Button>
            }
          />
        ) : canManage ? (
          <AdminTurnBoard
            // Each search starts showing every status; leaving it brings back the default.
            key={searchTerm}
            turns={shown}
            allTurns={rows}
            jornadaTurns={search?.jornadaTurns}
            initialFilter={search ? "todas" : undefined}
            searchTerm={searchTerm}
            vehicles={vehicles}
            scheduleWarnings={scheduleWarnings}
            muleGroups={muleGroups}
            addresses={addresses}
            clients={clients}
            points={points}
            showDate={multiDay || search !== null}
          />
        ) : (
          <EnturnerTurnBoard turns={shown} addresses={addresses} clients={clients} points={points} showDate={multiDay} />
        )}
        </div>

        </div>
      )}

      <TurnToaster />
    </div>
    </RestrictionProvider>
  );
}
