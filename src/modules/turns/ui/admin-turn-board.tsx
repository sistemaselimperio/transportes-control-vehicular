"use client";

import { Eye, Flag, Route, Truck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ActionMenu } from "@/modules/petty-cash/ui/action-menu";
import { arriveTurnAction, departTurnAction } from "../application/turn-actions";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { CompanyPointRow } from "../domain/company-point";
import type { TurnView } from "../domain/turn-board";
import type { CatalogClient } from "./stop-draft";
import { StatusCounters } from "./status-counters";
import { TurnDetailPanel, type DetailPanel } from "./turn-detail-panel";
import { TurnEmpty } from "./turn-empty";
import { TurnSheet } from "./turn-sheet";
import { TurnTable } from "./turn-table";
import { BTN } from "./turn-styles";
import { DEFAULT_TURN_FILTER, filterTurns, nextAction, nextActionLabel, originCounts, originSummaryText, TURN_FILTERS, type NextAction, type TurnFilter } from "./turn-view-model";
import { remissionText } from "./turn-cells";
import { useTurnAction } from "./use-turn-action";

const ICONS = { assign: Truck, depart: Route, arrive: Flag } as const;

/**
 * The admin's requests: status counters as filters, the table, and the side panel of the open request.
 * `turns` are the ones shown (already filtered by place); `allTurns` every request of the range.
 */
export function AdminTurnBoard({
  turns,
  allTurns,
  vehicles,
  addresses,
  clients,
  points,
  showDate,
}: {
  turns: readonly TurnView[];
  allTurns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  addresses: readonly string[];
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  showDate: boolean;
}) {
  const { run, pending } = useTurnAction();
  const [filter, setFilter] = useState<TurnFilter>(DEFAULT_TURN_FILTER);
  const [selected, setSelected] = useState<{ id: number; panel: DetailPanel } | null>(null);
  // The panel reads the live request, so what a server action changed shows at once; a deleted one closes it.
  const current = selected ? allTurns.find((t) => t.id === selected.id) : undefined;
  // The assignment weighs the other requests of the same jornada only.
  const sameDay = current ? allTurns.filter((t) => t.date === current.date) : [];
  const visible = filterTurns(turns, filter);
  const filterLabel = TURN_FILTERS.find((f) => f.key === filter)?.label.toLowerCase() ?? "";

  function step(turn: TurnView, action: NextAction) {
    if (action === "assign") setSelected({ id: turn.id, panel: "assign" });
    else if (action === "depart") run(() => departTurnAction(turn.id));
    else run(() => arriveTurnAction(turn.id));
  }

  if (turns.length === 0) return <TurnEmpty title="Aún no hay solicitudes" hint={showDate ? "No hay solicitudes en estas fechas." : "Cuando se cree una solicitud para este día aparecerá aquí."} />;

  return (
    <section aria-label="Solicitudes" className="space-y-3">
      <StatusCounters turns={turns} value={filter} onChange={setFilter} />
      <p className="text-sm text-muted-foreground">
        <span className="sr-only">Solicitudes por momento del pedido: </span>
        {originSummaryText(originCounts(allTurns))}
      </p>
      {visible.length === 0 ? (
        <TurnEmpty
          title={`No hay solicitudes ${filterLabel}`}
          hint="Prueba con otro filtro para ver el resto."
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
          showDate={showDate}
          onOpen={(turn) => setSelected({ id: turn.id, panel: null })}
          action={(turn) => {
            const action = nextAction(turn);
            const Icon = action === null ? null : ICONS[action];
            const label = `${remissionText(turn)} · ${turn.destination}`;
            return (
              <div className="inline-flex items-center gap-1">
                {action !== null && Icon && (
                  <Button className={BTN} disabled={pending} onClick={() => step(turn, action)} aria-label={`${nextActionLabel(action)}: solicitud ${label}`}>
                    <Icon aria-hidden />
                    {nextActionLabel(action)}
                  </Button>
                )}
                {/* The row also opens the panel; the menu makes it discoverable, as on the enturners' rows. */}
                <ActionMenu label={`Acciones de la solicitud ${label}`} items={[{ label: "Ver remisiones", icon: Eye, onSelect: () => setSelected({ id: turn.id, panel: null }) }]} />
              </div>
            );
          }}
        />
      )}

      <TurnSheet open={current !== undefined} onOpenChange={(open) => !open && setSelected(null)} variant="drawer" title="Solicitud" description={current ? `${remissionText(current)} · ${current.destination}` : undefined}>
        {current && selected && <TurnDetailPanel key={`${current.id}-${selected.panel}`} turn={current} turns={sameDay} vehicles={vehicles} addresses={addresses} clients={clients} points={points} initialPanel={selected.panel} onClose={() => setSelected(null)} />}
      </TurnSheet>
    </section>
  );
}
