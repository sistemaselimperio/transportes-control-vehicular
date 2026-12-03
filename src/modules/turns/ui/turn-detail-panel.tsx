"use client";

import { ExternalLink, Pencil, Trash2, Truck, X, XCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { assignTurnAction, cancelTurnAction, deleteTurnAction } from "../application/turn-actions";
import type { SuggestionVehicle } from "../domain/assignment-suggestions";
import type { TurnView } from "../domain/turn-board";
import { AssignPanel } from "./assign-panel";
import { DeleteConfirm } from "./delete-confirm";
import { EditTurnForm } from "./edit-turn-form";
import { NotFulfilledForm } from "./not-fulfilled-form";
import { PlateOrDash, remissionText, WeightText, WhoText } from "./turn-cells";
import { TurnStatusBadge } from "./turn-status-badge";
import { BTN } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

export type DetailPanel = "assign" | "edit" | "notFulfilled" | "delete" | null;

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

/** Everything the admin can do with one request, in the side panel: facts, steps, forms and the remission file. */
export function TurnDetailPanel({
  turn,
  turns,
  vehicles,
  addresses,
  initialPanel,
  onClose,
}: {
  turn: TurnView;
  turns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  addresses: readonly string[];
  initialPanel: DetailPanel;
  /** Closes the whole side panel. */
  onClose: () => void;
}) {
  const { run, pending } = useTurnAction();
  const [panel, setPanel] = useState<DetailPanel>(initialPanel);
  const toggle = (next: Exclude<DetailPanel, null>) => setPanel((current) => (current === next ? null : next));
  const closePanel = () => setPanel(null);
  const label = `${remissionText(turn)} · ${turn.destination}`;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Fact label="Estado"><TurnStatusBadge status={turn.status} /></Fact>
        <Fact label="Remisión">{remissionText(turn)}</Fact>
        <Fact label="Peso"><WeightText turn={turn} /></Fact>
        <Fact label="Carro"><PlateOrDash turn={turn} /></Fact>
        <Fact label="Quién"><WhoText turn={turn} marker={false} /></Fact>
        <div className="col-span-2 min-w-0 sm:col-span-3">
          <dt className="text-xs text-muted-foreground">Lugar</dt>
          <dd className="text-sm font-medium break-words whitespace-pre-line">{turn.destination}</dd>
        </div>
        {turn.notes && (
          <div className="col-span-2 min-w-0 sm:col-span-3">
            <dt className="text-xs text-muted-foreground">Observación</dt>
            <dd className="text-sm font-medium break-words whitespace-pre-line">{turn.notes}</dd>
          </div>
        )}
      </dl>
      {turn.notFulfilledReason && <p className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">No cumplido: {turn.notFulfilledReason}</p>}

      <div className="flex flex-wrap items-center gap-2 border-y py-3">
        {turn.canAssign && (
          <Button variant={panel === "assign" ? "default" : "outline"} className={BTN} disabled={pending} aria-expanded={panel === "assign"} onClick={() => toggle("assign")} aria-label={`${turn.vehicleId === null ? "Asignar vehículo a" : "Cambiar el vehículo de"} la solicitud ${label}`}>
            <Truck aria-hidden />
            {turn.vehicleId === null ? "Asignar" : "Cambiar carro"}
          </Button>
        )}
        {turn.canAssign && turn.status === "asignado" && (
          <Button variant="outline" className={BTN} disabled={pending} onClick={() => run(() => assignTurnAction(turn.id, { vehicleId: null }))}>
            Quitar vehículo
          </Button>
        )}
        {turn.canEdit && (
          <Button variant="outline" className={BTN} disabled={pending} aria-expanded={panel === "edit"} onClick={() => toggle("edit")}>
            <Pencil aria-hidden />
            Editar
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-1 sm:ml-auto">
          {turn.canMarkNotFulfilled && (
            <Button variant="ghost" className={`${BTN} text-destructive hover:bg-destructive-soft hover:text-destructive`} disabled={pending} aria-expanded={panel === "notFulfilled"} onClick={() => toggle("notFulfilled")}>
              <XCircle aria-hidden />
              No cumplido
            </Button>
          )}
          {turn.canCancel && (
            <Button variant="ghost" className={`${BTN} text-destructive hover:bg-destructive-soft hover:text-destructive`} disabled={pending} onClick={() => run(() => cancelTurnAction(turn.id), onClose)}>
              <X aria-hidden />
              Cancelar
            </Button>
          )}
          {turn.canDelete && panel !== "delete" && (
            <Button variant="ghost" className={`${BTN} text-destructive hover:bg-destructive-soft hover:text-destructive`} disabled={pending} onClick={() => toggle("delete")} title="Borrar elimina la solicitud sin dejar rastro; Cancelar deja registro.">
              <Trash2 aria-hidden />
              Borrar
            </Button>
          )}
        </div>
      </div>

      {panel === "assign" && turn.canAssign && <AssignPanel turn={turn} turns={turns} vehicles={vehicles} onClose={closePanel} />}
      {panel === "edit" && turn.canEdit && <EditTurnForm turn={turn} addresses={addresses} onClose={closePanel} />}
      {panel === "notFulfilled" && turn.canMarkNotFulfilled && <NotFulfilledForm turn={turn} onClose={closePanel} />}
      {panel === "delete" && turn.canDelete && <DeleteConfirm label={label} pending={pending} onConfirm={() => run(() => deleteTurnAction(turn.id), onClose)} onCancel={closePanel} />}

      {turn.canViewFile && <RemissionViewer turnId={turn.id} label={label} />}
    </div>
  );
}

/** The stored remission shown inline (the route streams it inline: PDF or image). */
export function RemissionViewer({ turnId, label }: { turnId: number; label: string }) {
  const src = `/api/enturnamientos/${turnId}/archivo`;
  return (
    <section aria-label="Remisión" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Remisión</h3>
        <a href={src} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/70 md:min-h-0">
          <ExternalLink className="size-4" aria-hidden />
          Abrir en otra pestaña
        </a>
      </div>
      <iframe src={src} title={`Remisión ${label}`} className="h-[28rem] w-full rounded-lg border bg-muted" />
    </section>
  );
}
