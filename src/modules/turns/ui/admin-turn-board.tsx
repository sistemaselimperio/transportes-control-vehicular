"use client";

import { Flag, Route, Truck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { TurnView } from "../domain/turn-board";
import { StatusCounters } from "./status-counters";
import { TurnDetailPanel, type DetailPanel } from "./turn-detail-panel";
import { TurnEmpty } from "./turn-empty";
import { TurnSheet } from "./turn-sheet";
import { TurnTable } from "./turn-table";
import { BTN } from "./turn-styles";
import { DEFAULT_TURN_FILTER, filterTurns, nextAction, nextActionLabel, TURN_FILTERS, type NextAction, type TurnFilter } from "./turn-view-model";
import { remissionText } from "./turn-cells";

const ICONS = { assign: Truck, depart: Route, arrive: Flag } as const;

/** The admin's day: status counters as filters, the table, and the side panel of the open request. */
export function AdminTurnBoard({ turns, vehicles, addresses }: { turns: readonly TurnView[]; vehicles: ReadonlyArray<SuggestionVehicle>; addresses: readonly string[] }) {
  const [filter, setFilter] = useState<TurnFilter>(DEFAULT_TURN_FILTER);
  const [selected, setSelected] = useState<{ id: number; panel: DetailPanel } | null>(null);
  // The panel reads the live request, so what a server action changed shows at once; a deleted one closes it.
  const current = selected ? turns.find((t) => t.id === selected.id) : undefined;
  const visible = filterTurns(turns, filter);
  const filterLabel = TURN_FILTERS.find((f) => f.key === filter)?.label.toLowerCase() ?? "";

  function step(turn: TurnView, action: NextAction) {
    if (action === "assign") setSelected({ id: turn.id, panel: "assign" });
  }

  if (turns.length === 0) return <TurnEmpty title="Aún no hay solicitudes" hint="Cuando se cree una solicitud para esta jornada aparecerá aquí." />;

  return (
    <section aria-label="Solicitudes del día" className="space-y-3">
      <StatusCounters turns={turns} value={filter} onChange={setFilter} />
      {visible.length === 0 ? (
        <TurnEmpty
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
        <TurnTable
          turns={visible}
          variant="admin"
          onOpen={(turn) => setSelected({ id: turn.id, panel: null })}
          action={(turn) => {
            const action = nextAction(turn);
            // The trip steps (Salió / Llegó) are hidden for now: only assigning is offered.
            if (action !== "assign") return null;
            const Icon = ICONS[action];
            return (
              <Button className={BTN} onClick={() => step(turn, action)} aria-label={`${nextActionLabel(action)}: solicitud ${remissionText(turn)} · ${turn.destination}`}>
                <Icon aria-hidden />
                {nextActionLabel(action)}
              </Button>
            );
          }}
        />
      )}

      <TurnSheet open={current !== undefined} onOpenChange={(open) => !open && setSelected(null)} variant="drawer" title="Solicitud" description={current ? `${remissionText(current)} · ${current.destination}` : undefined}>
        {current && selected && <TurnDetailPanel key={`${current.id}-${selected.panel}`} turn={current} turns={turns} vehicles={vehicles} addresses={addresses} initialPanel={selected.panel} onClose={() => setSelected(null)} />}
      </TurnSheet>
    </section>
  );
}
