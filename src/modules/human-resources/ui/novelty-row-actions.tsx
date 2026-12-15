"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import { deleteIncapacityAction, deleteLeaveAction, deleteLicenseAction, deleteVacationAction } from "../application/novelty-actions";
import type { IncapacityRecord, LeaveRecord, LicenseRecord, VacationRecord } from "../domain/novelty";
import { IncapacityForm, LeaveForm, LicenseForm, VacationForm } from "./novelty-forms";

export type NoveltyTarget =
  | { kind: "incapacity"; record: IncapacityRecord }
  | { kind: "leave"; record: LeaveRecord }
  | { kind: "license"; record: LicenseRecord }
  | { kind: "vacation"; record: VacationRecord };

const EDIT_TITLES: Record<NoveltyTarget["kind"], string> = {
  incapacity: "Editar incapacidad",
  leave: "Editar permiso",
  license: "Editar licencia",
  vacation: "Editar período de vacaciones",
};

/** What the forms need to show the balances while editing (known only on the employee's own file). */
export interface NoveltyContext {
  holidayDates: readonly string[];
  /** Balance a leave that discounts vacation is checked against. */
  leaveBalance?: number;
  /** Total vacation days available, with the periods taken already subtracted. */
  vacationAvailable?: number;
}

/** Editar / Eliminar of one novelty row, each in its own panel. */
export function NoveltyRowActions({ target, summary, context, onDone, compact = false, leading }: { target: NoveltyTarget; summary: string; context: NoveltyContext; onDone: (message: string) => void; /** Icon-only buttons (the label stays for screen readers and as a tooltip), for one-line rows. */ compact?: boolean; /** Extra controls before Editar, e.g. a link to the attachment. */ leading?: ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const done = (message: string) => {
    setEditing(false);
    onDone(message);
  };
  const common = { holidayDates: context.holidayDates, onDone: done, onCancel: () => setEditing(false) };

  const remove = () => {
    switch (target.kind) {
      case "incapacity":
        return deleteIncapacityAction(target.record.id);
      case "leave":
        return deleteLeaveAction(target.record.id);
      case "license":
        return deleteLicenseAction(target.record.id);
      case "vacation":
        return deleteVacationAction(target.record.id);
    }
  };

  return (
    <div className="flex items-center justify-end gap-1">
      {leading}
      <Button type="button" variant="outline" size="sm" title="Editar" className={compact ? "size-9 p-0 md:size-8" : "h-9 gap-1 px-3 md:h-8"} onClick={() => setEditing(true)}>
        <Pencil className="size-3.5" aria-hidden />
        <span className={compact ? "sr-only" : undefined}>Editar</span>
      </Button>
      <Button type="button" variant="ghost" size="sm" title="Eliminar" className={compact ? "size-9 p-0 text-destructive md:size-8" : "h-9 gap-1 px-3 text-destructive md:h-8"} onClick={() => setDeleting(true)}>
        <Trash2 className="size-3.5" aria-hidden />
        <span className={compact ? "sr-only" : undefined}>Eliminar</span>
      </Button>

      <SlideOver open={editing} onOpenChange={setEditing} title={EDIT_TITLES[target.kind]} description={summary}>
        {target.kind === "incapacity" && <IncapacityForm record={target.record} {...common} />}
        {target.kind === "leave" && <LeaveForm record={target.record} vacationBalance={context.leaveBalance} {...common} />}
        {target.kind === "license" && <LicenseForm record={target.record} {...common} />}
        {target.kind === "vacation" && <VacationForm record={target.record} available={context.vacationAvailable} {...common} />}
      </SlideOver>

      <ConfirmDeleteDialog
        open={deleting}
        title="Eliminar novedad"
        description={summary}
        warning="Se elimina esta novedad y los cálculos se recalculan."
        action={remove}
        onClose={() => setDeleting(false)}
        onDone={onDone}
      />
    </div>
  );
}
