"use client";

import { useState } from "react";
import { arriveTurnAction, assignTurnAction, cancelTurnAction, deleteTurnAction, departTurnAction } from "../application/turn-actions";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { TurnView } from "../domain/turn-board";
import { AssignPanel } from "./assign-panel";
import { DeleteConfirm } from "./delete-confirm";
import { EditTurnForm } from "./edit-turn-form";
import { InlineError } from "./inline-error";
import { NotFulfilledForm } from "./not-fulfilled-form";
import { TurnActions, hasTurnActions, type TurnPanel } from "./turn-actions";
import { TurnCard } from "./turn-card";
import { useTurnAction } from "./use-turn-action";

/** One request of the queue: owns the open panel and the running action, and wires them into the card. */
export function TurnItem({
  turn,
  turns,
  vehicles,
  addresses,
  onDone,
}: {
  turn: TurnView;
  turns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  addresses: readonly string[];
  onDone: (message: string) => void;
}) {
  const { run, pending, error } = useTurnAction(onDone);
  const [panel, setPanel] = useState<TurnPanel>(null);
  const toggle = (next: Exclude<TurnPanel, null>) => setPanel((current) => (current === next ? null : next));
  const close = () => setPanel(null);
  const label = `${turn.remissionNumber ?? turn.product ?? "sin remisión"} · ${turn.destination}`;

  return (
    <TurnCard
      turn={turn}
      label={label}
      actions={
        hasTurnActions(turn) ? (
          <TurnActions
            turn={turn}
            label={label}
            pending={pending}
            panel={panel}
            onToggle={toggle}
            onDepart={() => run(() => departTurnAction(turn.id))}
            onArrive={() => run(() => arriveTurnAction(turn.id))}
            onUnassign={() => run(() => assignTurnAction(turn.id, { vehicleId: null }))}
            onCancel={() => run(() => cancelTurnAction(turn.id))}
          />
        ) : undefined
      }
      panels={
        <>
          {panel === "edit" && turn.canEdit && <EditTurnForm turn={turn} addresses={addresses} onDone={onDone} onClose={close} />}
          {panel === "assign" && turn.canAssign && <AssignPanel turn={turn} turns={turns} vehicles={vehicles} onDone={onDone} onClose={close} />}
          {panel === "notFulfilled" && turn.canMarkNotFulfilled && <NotFulfilledForm turn={turn} onDone={onDone} onClose={close} />}
          {turn.canDelete && panel === "delete" && (
            <DeleteConfirm label={label} pending={pending} onConfirm={() => run(() => deleteTurnAction(turn.id))} onCancel={close} />
          )}
          <InlineError error={error} />
        </>
      }
    />
  );
}
