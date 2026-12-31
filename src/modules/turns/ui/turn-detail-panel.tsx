"use client";

import { ExternalLink, Flag, MessageCircle, Pencil, Route, Trash2, Truck, Undo2, X, XCircle } from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { arriveTurnAction, assignTurnAction, cancelTurnAction, deleteTurnAction, departTurnAction, undoArriveTurnAction, undoDepartTurnAction } from "../application/turn-actions";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { dayLoadLabel, tripCount, tripsLabel, vehicleLoad, type SuggestionVehicle } from "../domain/assignment-suggestions";
import type { CompanyPointRow } from "../domain/company-point";
import type { MuleGroup } from "../domain/mule-allotment";
import type { TurnView } from "../domain/turn-board";
import { turnWhatsAppUrl } from "../domain/turn-whatsapp";
import { AssignPanel } from "./assign-panel";
import { DeleteConfirm } from "./delete-confirm";
import { EditTurnForm } from "./edit-turn-form";
import { NotFulfilledForm } from "./not-fulfilled-form";
import type { CatalogClient } from "./stop-draft";
import { StopsList } from "./stops-list";
import { OriginBadge, PlateOrDash, remissionText, WeightText, WhoText } from "./turn-cells";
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
  scheduleWarnings,
  muleGroups,
  addresses,
  clients,
  points,
  initialPanel,
  onClose,
}: {
  turn: TurnView;
  turns: readonly TurnView[];
  vehicles: ReadonlyArray<SuggestionVehicle>;
  scheduleWarnings: Readonly<Record<string, string>>;
  muleGroups: Readonly<Record<string, MuleGroup>>;
  addresses: readonly string[];
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  initialPanel: DetailPanel;
  /** Closes the whole side panel. */
  onClose: () => void;
}) {
  const { run, pending } = useTurnAction();
  const [panel, setPanel] = useState<DetailPanel>(initialPanel);
  const toggle = (next: Exclude<DetailPanel, null>) => setPanel((current) => (current === next ? null : next));
  const closePanel = () => setPanel(null);
  const [fileStop, setFileStop] = useState<number | null>(null);
  const label = `${remissionText(turn)} · ${turn.destination}`;
  const vehicle = turn.vehicleId === null ? null : (vehicles.find((v) => v.id === turn.vehicleId) ?? null);
  // What the vehicle carries on the jornada of this request (this one included) against its capacity, and its trips: informative only.
  const dayLoad =
    turn.vehicleId === null
      ? null
      : [
          vehicle?.capacity != null ? dayLoadLabel({ load: vehicleLoad(turn.vehicleId, turns), capacity: vehicle.capacity, today: turn.date === todayInBogota() }) : null,
          tripsLabel(tripCount(turn.vehicleId, turns)),
        ]
          .filter((part) => part !== null)
          .join(" · ");

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Fact label="Estado"><TurnStatusBadge status={turn.status} /></Fact>
        <Fact label="Pedido hecho"><OriginBadge origin={turn.origin} /></Fact>
        <Fact label="Peso total"><WeightText turn={turn} /></Fact>
        <Fact label="Carro">
          <PlateOrDash turn={turn} />
          {dayLoad && <span className="num text-muted-foreground"> · {dayLoad}</span>}
        </Fact>
        <Fact label="Quién"><WhoText turn={turn} marker={false} /></Fact>
        {turn.notes && (
          <div className="col-span-2 min-w-0 sm:col-span-3">
            <dt className="text-xs text-muted-foreground">Observación</dt>
            <dd className="text-sm font-medium break-words whitespace-pre-line">{turn.notes}</dd>
          </div>
        )}
      </dl>
      <StopsList turn={turn} onFile={setFileStop} />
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
        {turn.canDepart && (
          <Button className={BTN} disabled={pending} onClick={() => run(() => departTurnAction(turn.id))} aria-label={`Salió: solicitud ${label}`}>
            <Route aria-hidden />
            Salió
          </Button>
        )}
        {turn.canArrive && (
          <Button variant={turn.canDepart ? "outline" : "default"} className={BTN} disabled={pending} onClick={() => run(() => arriveTurnAction(turn.id))} aria-label={`Llegó: solicitud ${label}`}>
            <Flag aria-hidden />
            Llegó
          </Button>
        )}
        {turn.canUndoDepart && (
          <Button variant="outline" className={BTN} disabled={pending} onClick={() => run(() => undoDepartTurnAction(turn.id))} aria-label={`Deshacer salida: solicitud ${label}`}>
            <Undo2 aria-hidden />
            Deshacer salida
          </Button>
        )}
        {turn.canUndoArrive && (
          <Button variant="outline" className={BTN} disabled={pending} onClick={() => run(() => undoArriveTurnAction(turn.id))} aria-label={`Deshacer llegada: solicitud ${label}`}>
            <Undo2 aria-hidden />
            Deshacer llegada
          </Button>
        )}
        {turn.vehicleId !== null && turn.status !== "cancelado" && (
          // wa.me with the summary and no number: WhatsApp asks whom (contact or group) to send it to.
          <a
            href={turnWhatsAppUrl(turn)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Enviar por WhatsApp la solicitud ${label}`}
            className={buttonVariants({ variant: "outline", className: BTN })}
          >
            <MessageCircle aria-hidden />
            WhatsApp
          </a>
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

      {panel === "assign" && turn.canAssign && <AssignPanel turn={turn} turns={turns} vehicles={vehicles} scheduleWarnings={scheduleWarnings} muleGroups={muleGroups} onClose={closePanel} />}
      {panel === "edit" && turn.canEdit && <EditTurnForm turn={turn} addresses={addresses} clients={clients} points={points} onClose={closePanel} />}
      {panel === "notFulfilled" && turn.canMarkNotFulfilled && <NotFulfilledForm turn={turn} onClose={closePanel} />}
      {panel === "delete" && turn.canDelete && <DeleteConfirm label={label} pending={pending} onConfirm={() => run(() => deleteTurnAction(turn.id), onClose)} onCancel={closePanel} />}

      {fileStop !== null && <RemissionViewer stopId={fileStop} label={label} onClose={() => setFileStop(null)} />}
    </div>
  );
}

/** The stops of a request and, on demand, the remission of one of them (the enturner's view of her requests). */
export function StopsDetail({ turn }: { turn: TurnView }) {
  const [fileStop, setFileStop] = useState<number | null>(null);
  return (
    <div className="space-y-4">
      <StopsList turn={turn} onFile={setFileStop} />
      {fileStop !== null && <RemissionViewer stopId={fileStop} label={remissionText(turn)} onClose={() => setFileStop(null)} />}
    </div>
  );
}

/** The stored remission shown inline (the route streams it inline: PDF or image). */
export function RemissionViewer({ stopId, label, onClose }: { stopId: number; label: string; onClose: () => void }) {
  const src = `/api/enturnamientos/paradas/${stopId}/archivo`;
  return (
    <section aria-label="Remisión" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Remisión</h3>
        <a href={src} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/70 md:min-h-0">
          <ExternalLink className="size-4" aria-hidden />
          Abrir en otra pestaña
        </a>
        <Button type="button" variant="ghost" className={BTN} onClick={onClose}>
          Cerrar
        </Button>
      </div>
      <iframe src={src} title={`Remisión ${label}`} className="h-[28rem] w-full rounded-lg border bg-muted" />
    </section>
  );
}
