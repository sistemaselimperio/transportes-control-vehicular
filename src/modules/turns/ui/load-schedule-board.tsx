"use client";

import { Ban, Check, Flag, Pencil, Plus, Route, Trash2, Truck, Undo2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ActionMenu } from "@/modules/petty-cash/ui/action-menu";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { applyScheduleEventAction, confirmScheduleAction, deleteScheduleAction } from "../application/load-schedule-actions";
import type { LoadScheduleData, ScheduleRow } from "../application/load-schedule-queries";
import type { MuleGroup } from "../domain/mule-allotment";
import { isMultiDay, rangeHref, type TurnRange } from "../domain/turn-range";
import { ScheduleConfirm } from "./load-schedule-confirm";
import { ConfirmOtherForm, ScheduleForm } from "./load-schedule-form";
import { ScheduleTable } from "./load-schedule-table";
import { defaultScheduleDate, pendingOutside, rowActions, type ScheduleRowAction } from "./load-schedule-view-model";
import { RangePicker } from "./range-picker";
import { TurnEmpty } from "./turn-empty";
import { TurnSheet } from "./turn-sheet";
import { BTN } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

const ACTIONS: Record<ScheduleRowAction, { label: string; icon: LucideIcon; destructive?: boolean }> = {
  confirm: { label: "Confirmar", icon: Check },
  confirmOther: { label: "Confirmar con otro vehículo", icon: Truck },
  depart: { label: "Salió", icon: Route },
  arrive: { label: "Llegó", icon: Flag },
  undoDepart: { label: "Deshacer salida", icon: Undo2 },
  undoArrive: { label: "Deshacer llegada", icon: Undo2 },
  edit: { label: "Editar", icon: Pencil },
  cancel: { label: "Cancelar viaje", icon: Ban, destructive: true },
  delete: { label: "Borrar", icon: Trash2, destructive: true },
};

type Open = { row: ScheduleRow; kind: "edit" | "confirmOther" } | { kind: "create" } | null;

/** The "Programación" tab: the trips of the range, typed by hand by the loader and confirmed by the admin. */
export function LoadScheduleBoard({
  data,
  range,
  today,
  muleGroups,
}: {
  data: LoadScheduleData;
  range: TurnRange;
  today: string;
  /** For the notice of pending trips on another group's mula. */
  muleGroups: Readonly<Record<string, MuleGroup>>;
}) {
  const { run, pending } = useTurnAction();
  const [open, setOpen] = useState<Open>(null);
  const [asking, setAsking] = useState<{ id: number; kind: "cancel" | "delete" } | null>(null);
  const close = () => setOpen(null);

  if (!data.ok) return <TurnEmpty title="No se pudo cargar la programación" hint="Recarga la página para intentarlo de nuevo." />;

  const { access, rows, vehicles } = data;
  const elsewhere = pendingOutside(data.pending, range);
  const minDate = access === "proposer" ? today : undefined;

  function act(row: ScheduleRow, action: ScheduleRowAction) {
    const seen = { id: row.id, version: row.version };
    setAsking(null);
    if (action === "edit" || action === "confirmOther") setOpen({ row, kind: action });
    else if (action === "cancel" || action === "delete") setAsking({ id: row.id, kind: action });
    else if (action === "confirm") run(() => confirmScheduleAction(seen));
    else run(() => applyScheduleEventAction(seen, action));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <RangePicker range={range} today={today} view="programacion" />
        <Button className="ml-auto h-11 px-4 md:h-9" onClick={() => setOpen({ kind: "create" })}>
          <Plus aria-hidden />
          Agregar viaje
        </Button>
      </div>

      {elsewhere.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 rounded-2xl border bg-card px-4 py-1 text-sm">
          <span className="font-medium">Hay viajes por confirmar en otras fechas:</span>
          {elsewhere.map((p) => (
            <Link
              key={p.date}
              href={rangeHref({ from: p.date, to: p.date }, today, "programacion")}
              className="inline-flex min-h-11 items-center font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-9"
            >
              {formatShortDate(p.date)} ({p.count})
            </Link>
          ))}
        </p>
      )}

      {rows.length === 0 ? (
        <TurnEmpty title="No hay viajes programados" hint={isMultiDay(range) ? "No hay viajes en estas fechas." : "Los viajes que se agreguen para este día aparecerán aquí."} />
      ) : (
        <ScheduleTable
          rows={rows}
          muleGroups={muleGroups}
          showDate={isMultiDay(range)}
          action={(row) => {
            const { primary, menu } = rowActions(access, row.status);
            const label = `${row.plate} · ${row.supplier}`;
            const Icon = primary ? ACTIONS[primary].icon : null;
            return (
              <div className="inline-flex items-center gap-1">
                {primary && Icon && (
                  <Button className={BTN} disabled={pending} onClick={() => act(row, primary)} aria-label={`${ACTIONS[primary].label}: viaje ${label}`}>
                    <Icon aria-hidden />
                    {ACTIONS[primary].label}
                  </Button>
                )}
                {menu.length > 0 && <ActionMenu label={`Acciones del viaje ${label}`} items={menu.map((action) => ({ ...ACTIONS[action], onSelect: () => act(row, action) }))} />}
              </div>
            );
          }}
          confirmation={(row) => {
            // The status may have moved on since the question was opened.
            if (asking?.id !== row.id || !rowActions(access, row.status).menu.includes(asking.kind)) return null;
            const seen = { id: row.id, version: row.version };
            const done = () => setAsking(null);
            return (
              <ScheduleConfirm
                label={`Confirmar: ${ACTIONS[asking.kind].label} ${row.plate}`}
                question={asking.kind === "delete" ? "¿Borrar este viaje? No deja rastro." : "¿Cancelar este viaje? Queda registrado como cancelado."}
                pending={pending}
                onConfirm={() => run(() => (asking.kind === "delete" ? deleteScheduleAction(seen) : applyScheduleEventAction(seen, "cancel")), done)}
                onCancel={done}
              />
            );
          }}
        />
      )}

      <TurnSheet
        open={open !== null}
        onOpenChange={(next) => !next && close()}
        variant="dialog"
        title={open?.kind === "edit" ? "Editar viaje" : open?.kind === "confirmOther" ? "Confirmar con otro vehículo" : "Agregar viaje"}
        description={open && open.kind !== "create" ? `${open.row.plate} · ${open.row.supplier} · ${open.row.destinations}` : undefined}
      >
        {open?.kind === "confirmOther" ? (
          <ConfirmOtherForm row={open.row} vehicles={vehicles} onDone={close} />
        ) : open ? (
          <ScheduleForm row={open.kind === "edit" ? open.row : undefined} vehicles={vehicles} defaultDate={defaultScheduleDate(range, today)} minDate={minDate} onDone={close} />
        ) : null}
      </TurnSheet>
    </div>
  );
}
