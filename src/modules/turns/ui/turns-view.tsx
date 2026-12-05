"use client";

import { CalendarX, MapPinned } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { formatShortDate } from "@/modules/shared/domain/dates";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { CompanyPointRow } from "../domain/company-point";
import type { TurnBoard, TurnView } from "../domain/turn-board";
import { isMultiDay, type TurnRange } from "../domain/turn-range";
import { AdminTurnBoard } from "./admin-turn-board";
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
import { ALL_PLACES, filterByPlace, filterByWeight, parseTonsBound, placeGroups } from "./turn-view-model";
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
  defaultTimes,
}: {
  range: TurnRange;
  today: string;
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
  defaultTimes: { opensTime: string; closesTime: string };
}) {
  const { day, canManage } = board;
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
  // The controls act on the chosen day, or on today for a range of several days.
  const controlDate = multiDay ? today : range.from;
  const dayLabel = controlDate === today ? "Hoy" : formatShortDate(controlDate);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Enturnamientos"
        description="Solicitudes: un vehículo con una o varias paradas (remisión, lugar y peso). Se puede solicitar solo mientras la jornada está abierta; Leidy asigna el vehículo y registra la salida y la llegada."
        actions={
          canManagePoints ? (
            <Link href="/enturnamientos/puntos" className="inline-flex h-11 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9">
              <MapPinned className="size-4" aria-hidden />
              Puntos
            </Link>
          ) : undefined
        }
      />

      {canManage ? (
        <JornadaBar range={range} today={today} board={board} defaultTimes={defaultTimes} action={<EnturnDialog board={board} addresses={addresses} requireLocation={requiresClientLocation} requirePoint={requiresCompanyPoint} clients={clients} points={points} />} />
      ) : (
        <div className="space-y-4">
          <EnturnDialog board={board} addresses={addresses} requireLocation={requiresClientLocation} requirePoint={requiresCompanyPoint} clients={clients} points={points} large dayLabel={dayLabel} />
          <RangePicker range={range} today={today} />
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
          <p className="font-medium">No hay jornada para esta fecha</p>
          <p className="text-sm text-muted-foreground">{canManage ? "Crea la jornada para recibir solicitudes." : "Cuando se defina el horario podrás hacer solicitudes."}</p>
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

      <TurnToaster />
    </div>
  );
}
