"use client";

import { Inbox } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { TurnView } from "../domain/turn-board";
import { TurnFilterBar } from "./turn-filter-bar";
import { TurnItem } from "./turn-item";
import { BTN } from "./turn-styles";
import { DEFAULT_TURN_FILTER, filterTurns, TURN_FILTERS, type TurnFilter } from "./turn-view-model";

function EmptyState({ title, hint, action }: { title: string; hint: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center">
      <Inbox className="size-6 text-muted-foreground" aria-hidden />
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{hint}</p>
      {action}
    </div>
  );
}

/** All the requests of the day by needed hour, filtered by status, each as a card with the actions the user may take. */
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
  const [filter, setFilter] = useState<TurnFilter>(DEFAULT_TURN_FILTER);

  if (turns.length === 0) {
    return <EmptyState title="Aún no hay solicitudes" hint="Cuando se cree una solicitud para esta jornada aparecerá aquí." />;
  }

  const visible = filterTurns(turns, filter);
  const filterLabel = TURN_FILTERS.find((f) => f.key === filter)?.label.toLowerCase() ?? "";

  return (
    <section aria-label="Solicitudes del día" className="space-y-3">
      <TurnFilterBar value={filter} onChange={setFilter} />
      <p role="status" className="text-xs text-muted-foreground">
        Mostrando {visible.length} de {turns.length} solicitudes
      </p>
      {visible.length === 0 ? (
        <EmptyState
          title={`No hay solicitudes ${filterLabel}`}
          hint="Prueba con otro filtro para ver el resto del día."
          action={
            filter !== "todas" ? (
              <Button variant="outline" className={BTN} onClick={() => setFilter("todas")}>
                Ver todas
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ol className="grid items-start gap-3 xl:grid-cols-2">
          {visible.map((turn) => (
            <TurnItem key={turn.id} turn={turn} turns={turns} vehicles={vehicles} addresses={addresses} onDone={onDone} />
          ))}
        </ol>
      )}
    </section>
  );
}
