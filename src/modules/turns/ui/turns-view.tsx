"use client";

import { CalendarX } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { TurnBoard } from "../domain/turn-board";
import { AdminTurnBoard } from "./admin-turn-board";
import { EnturnDialog } from "./enturn-dialog";
import { EnturnerTurnBoard } from "./enturner-board";
import { DatePicker, JornadaBar } from "./jornada-bar";
import { TurnToaster } from "./turn-toaster";

/**
 * Enturnamientos page. Two views over the same URL, decided by the flags in the board: the admin
 * (coordinator) gets the jornada bar, status filters and the side panel; the enturner gets the Enturnar
 * dialog and the day's table with her own rows marked.
 */
export function TurnsView({
  date,
  today,
  board,
  vehicles,
  addresses,
  defaultTimes,
}: {
  date: string;
  today: string;
  board: TurnBoard;
  vehicles: ReadonlyArray<SuggestionVehicle>;
  addresses: readonly string[];
  defaultTimes: { opensTime: string; closesTime: string };
}) {
  const { day, canManage } = board;

  return (
    <div className="space-y-5">
      <PageHeader title="Enturnamientos" description="Solicitudes del día: remisión, lugar y peso. Se puede solicitar solo mientras la jornada está abierta; Leidy asigna el vehículo y registra la salida y la llegada." />

      {canManage ? (
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <JornadaBar date={date} today={today} board={board} defaultTimes={defaultTimes} />
          </div>
          <EnturnDialog board={board} addresses={addresses} />
        </div>
      ) : (
        <div className="space-y-4">
          <EnturnDialog board={board} addresses={addresses} large />
          <DatePicker date={date} today={today} />
        </div>
      )}

      {!day ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center">
          <CalendarX className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-medium">No hay jornada para esta fecha</p>
          <p className="text-sm text-muted-foreground">{canManage ? "Crea la jornada para recibir solicitudes." : "Cuando se defina el horario podrás hacer solicitudes."}</p>
        </div>
      ) : canManage ? (
        <AdminTurnBoard turns={board.turns} vehicles={vehicles} addresses={addresses} />
      ) : (
        <EnturnerTurnBoard turns={board.turns} addresses={addresses} />
      )}

      <TurnToaster />
    </div>
  );
}
