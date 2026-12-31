"use client";

import { AlertTriangle, CircleCheck, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { formatShortDate, formatTimeInBogota, todayInBogota } from "@/modules/shared/domain/dates";
import { moveMuleAction, removeMuleAction, setMuleStatusAction } from "../application/mule-allotment-actions";
import { groupName, MULE_GROUPS, type MuleCellEntry } from "../domain/mule-allotment";
import { MuleCommentForm } from "./mule-comment-form";
import { ScheduleConfirm } from "./load-schedule-confirm";
import { MULE_STATUS_META } from "./mule-chip";
import { BTN, FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

/** One mula on one day: status, comment, last change and, for the admin, confirm, change of group and removal. A `locked` day only allows the removal. */
export function MuleDetail({ entry, canEdit, locked, onDone }: { entry: MuleCellEntry; canEdit: boolean; locked: boolean; onDone: () => void }) {
  const { run, pending } = useTurnAction();
  const [removing, setRemoving] = useState(false);
  const seen = { id: entry.id, version: entry.version };
  const { label, icon: Icon, tone } = MULE_STATUS_META[entry.status];
  const confirmed = entry.status === "confirmada";

  return (
    <div className="space-y-4 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{groupName(entry.group)}</span>
        <span className={cn("inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-xs font-medium ring-1 ring-inset", tone)}>
          <Icon className="size-3.5" aria-hidden />
          {label}
        </span>
        {entry.alert && (
          <span className="inline-flex items-center gap-1 rounded-[5px] bg-danger px-2 py-1 text-xs font-medium text-danger-foreground">
            <AlertTriangle className="size-3.5" aria-hidden />
            {entry.alert}
          </span>
        )}
      </p>
      {entry.comment && (!canEdit || locked) && <p className="break-words">{entry.comment}</p>}
      <p className="text-muted-foreground">
        {entry.lastChange
          ? `Último cambio: ${entry.lastChange.by ?? "usuario eliminado"} · ${formatShortDate(todayInBogota(entry.lastChange.at))}, ${formatTimeInBogota(entry.lastChange.at)}`
          : "Sin cambios registrados."}
      </p>

      {canEdit && (
        <>
          {locked && <p className="text-muted-foreground">Este día está bloqueado: solo puedes quitar la mula.</p>}
          {!locked && <Field label="Grupo" htmlFor="mule-detail-group">
            <NativeSelect id="mule-detail-group" className={FIELD} value={entry.group} disabled={pending} onChange={(e) => run(() => moveMuleAction(seen, e.target.value))}>
              {MULE_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {groupName(g)}
                </option>
              ))}
            </NativeSelect>
          </Field>}
          {/* The key takes in a comment someone else just saved. */}
          {!locked && <MuleCommentForm key={entry.comment} seen={seen} comment={entry.comment} onDone={onDone} />}
          {removing ? (
            <ScheduleConfirm
              label={`Confirmar: quitar ${entry.plate}`}
              question="¿Quitar la mula de este día?"
              pending={pending}
              onConfirm={() => run(() => removeMuleAction(seen), onDone)}
              onCancel={() => setRemoving(false)}
            />
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" className={cn(BTN, "mr-auto text-destructive hover:bg-destructive-soft hover:text-destructive")} disabled={pending} onClick={() => setRemoving(true)}>
                <Trash2 aria-hidden />
                Quitar de este día
              </Button>
              {!locked && <Button variant={confirmed ? "outline" : "default"} className={BTN} disabled={pending} onClick={() => run(() => setMuleStatusAction(seen, confirmed ? "pendiente" : "confirmada"))}>
                {confirmed ? <Undo2 aria-hidden /> : <CircleCheck aria-hidden />}
                {confirmed ? "Volver a pendiente" : "Confirmar"}
              </Button>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
