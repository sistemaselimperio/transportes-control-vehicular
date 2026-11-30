import { Flag, Loader2, Pencil, Route, Trash2, Truck, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TurnView } from "../domain/turn-board";
import { BTN } from "./turn-styles";

export type TurnPanel = "edit" | "assign" | "notFulfilled" | "delete" | null;
type OpenablePanel = Exclude<TurnPanel, null>;

type PrimaryAction = "assign" | "depart" | "arrive";

/** The one step the request needs next, when the actor may take it. */
function primaryAction(turn: TurnView): PrimaryAction | null {
  if (turn.status === "pendiente" && turn.canAssign) return "assign";
  if (turn.canDepart) return "depart";
  if (turn.status === "en_camino" && turn.canArrive) return "arrive";
  return null;
}

/** Whether the actor has any button to show for this request (the file link is not an action). */
export function hasTurnActions(turn: TurnView): boolean {
  return turn.canEdit || turn.canAssign || turn.canCancel || turn.canDelete || turn.canDepart || turn.canArrive || turn.canMarkNotFulfilled;
}

const QUIET_DESTRUCTIVE = "text-destructive hover:bg-destructive-soft hover:text-destructive";

/**
 * Role-aware buttons of a request. The next step is the filled button; the other steps are outlined; the
 * ones that end or erase the request sit apart in red. Presentational: the container owns what they do.
 */
export function TurnActions({
  turn,
  label,
  pending,
  panel,
  onToggle,
  onDepart,
  onArrive,
  onUnassign,
  onCancel,
}: {
  turn: TurnView;
  /** Names the request for screen readers. */
  label: string;
  pending: boolean;
  panel: TurnPanel;
  onToggle: (panel: OpenablePanel) => void;
  onDepart: () => void;
  onArrive: () => void;
  onUnassign: () => void;
  onCancel: () => void;
}) {
  const primary = primaryAction(turn);
  const assignText = turn.vehicleId === null ? "Asignar" : "Cambiar";
  const assignLabel = `${turn.vehicleId === null ? "Asignar vehículo a" : "Cambiar el vehículo de"} la solicitud ${label}`;
  const arriveLabel = `Marcar la llegada de la solicitud ${label}`;

  const hasSecondary =
    (turn.canAssign && primary !== "assign") || (turn.canAssign && turn.status === "asignado") || (turn.canArrive && primary !== "arrive") || turn.canEdit;
  const hasDanger = turn.canMarkNotFulfilled || turn.canCancel || (turn.canDelete && panel !== "delete");

  return (
    <div className="flex flex-wrap items-center gap-2">
      {primary === "assign" && (
        <Button className={BTN} disabled={pending} onClick={() => onToggle("assign")} aria-expanded={panel === "assign"} aria-label={assignLabel}>
          <Truck aria-hidden />
          {assignText}
        </Button>
      )}
      {primary === "depart" && (
        <Button className={BTN} disabled={pending} onClick={onDepart} aria-label={`Marcar la salida de la solicitud ${label}`}>
          <Route aria-hidden />
          Salió
        </Button>
      )}
      {primary === "arrive" && (
        <Button className={BTN} disabled={pending} onClick={onArrive} aria-label={arriveLabel}>
          <Flag aria-hidden />
          Llegó
        </Button>
      )}

      {hasSecondary && (
        <>
          {turn.canAssign && primary !== "assign" && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={() => onToggle("assign")} aria-expanded={panel === "assign"} aria-label={assignLabel}>
              <Truck aria-hidden />
              {assignText}
            </Button>
          )}
          {turn.canAssign && turn.status === "asignado" && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={onUnassign} aria-label={`Quitar el vehículo de la solicitud ${label}`}>
              Quitar vehículo
            </Button>
          )}
          {turn.canArrive && primary !== "arrive" && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={onArrive} aria-label={arriveLabel}>
              <Flag aria-hidden />
              Llegó
            </Button>
          )}
          {turn.canEdit && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={() => onToggle("edit")} aria-expanded={panel === "edit"} aria-label={`Editar la solicitud ${label}`}>
              <Pencil aria-hidden />
              Editar
            </Button>
          )}
        </>
      )}

      {hasDanger && (
        <div className={cn("flex flex-wrap items-center gap-1", (primary !== null || hasSecondary) && "sm:ml-auto")}>
          {turn.canMarkNotFulfilled && (
            <Button variant="ghost" className={cn(BTN, QUIET_DESTRUCTIVE)} disabled={pending} onClick={() => onToggle("notFulfilled")} aria-expanded={panel === "notFulfilled"} aria-label={`Marcar como no cumplida la solicitud ${label}`}>
              <XCircle aria-hidden />
              No cumplido
            </Button>
          )}
          {turn.canCancel && (
            <Button variant="ghost" className={cn(BTN, QUIET_DESTRUCTIVE)} disabled={pending} onClick={onCancel} aria-label={`Cancelar la solicitud ${label}`}>
              {pending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <X aria-hidden />}
              Cancelar
            </Button>
          )}
          {turn.canDelete && panel !== "delete" && (
            <Button
              variant="ghost"
              className={cn(BTN, QUIET_DESTRUCTIVE)}
              disabled={pending}
              onClick={() => onToggle("delete")}
              aria-label={`Borrar la solicitud ${label}`}
              title="Borrar elimina la solicitud sin dejar rastro; Cancelar deja registro."
            >
              <Trash2 aria-hidden />
              Borrar
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
