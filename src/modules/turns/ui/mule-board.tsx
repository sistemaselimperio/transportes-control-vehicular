"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { confirmMuleDayAction } from "../application/mule-allotment-actions";
import type { MuleData } from "../application/mule-allotment-queries";
import { addDays, freeDays, resolveWeek, shiftWeek, WEEK_PARAM, type MuleClash, type MuleGroup } from "../domain/mule-allotment";
import { RestrictionDetail, restrictionDayLabel } from "./cargo-restriction";
import { MuleAssignForm } from "./mule-assign-form";
import { MuleDetail } from "./mule-detail";
import { MuleGrid } from "./mule-grid";
import { MuleNoteForm } from "./mule-note-form";
import { TurnEmpty } from "./turn-empty";
import { TurnSheet } from "./turn-sheet";
import { BTN } from "./turn-styles";
import { useMuleDrop } from "./use-mule-drop";
import { useTurnAction } from "./use-turn-action";

type Open =
  | { kind: "assign"; prefill: { date: string; group?: MuleGroup; vehicleId?: number; clashes?: MuleClash[] } }
  | { kind: "detail"; id: number }
  | { kind: "note"; date: string }
  | { kind: "restriction"; date: string }
  | null;

/** The "Mulas" tab: one week of the tractor units by group. Everyone reads it, the turns admin edits it. */
export function MuleBoard({ data, today }: { data: MuleData; today: string }) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const { run, pending } = useTurnAction();
  const [open, setOpen] = useState<Open>(null);
  // Closing keeps `open`, so the dialog does not change its content while it fades out.
  const [visible, setVisible] = useState(false);
  const show = (next: Open) => {
    setOpen(next);
    setVisible(true);
  };
  const close = () => setVisible(false);
  const fromToday = resolveWeek(undefined, today);
  const { drop, saving, inFlight } = useMuleDrop(data.ok ? data.mules : [], (prefill) => show({ kind: "assign", prefill }));

  /** Changes only the week, keeping the view and the other params. */
  function goTo(start: string) {
    const url = new URL(window.location.href);
    if (start === fromToday) url.searchParams.delete(WEEK_PARAM);
    else url.searchParams.set(WEEK_PARAM, start);
    startNavigation(() => router.push(`${url.pathname}${url.search}`, { scroll: false }));
  }

  const days = data.ok ? data.days : [];
  // Read from the latest data, so an open dialog shows what was just saved.
  const entry = open?.kind === "detail" ? days.flatMap((d) => Object.values(d.groups).flat()).find((e) => e.id === open.id) : undefined;
  const noteDay = open?.kind === "note" ? days.find((d) => d.date === open.date) : undefined;
  const shown = visible && (open?.kind === "assign" || open?.kind === "restriction" || entry !== undefined || noteDay !== undefined);
  const title = entry ? `${entry.plate} · ${formatShortDate(entry.date)}` : noteDay ? `Nota del ${formatShortDate(noteDay.date)}` : open?.kind === "restriction" ? `Restricción de carga, ${restrictionDayLabel(open.date)}` : "Asignar mula";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border bg-card">
          <Button variant="ghost" className={BTN} disabled={navigating} onClick={() => goTo(shiftWeek(data.start, -1))} aria-label="7 días anteriores">
            <ChevronLeft aria-hidden />
          </Button>
          <p className="num min-w-24 text-center md:min-w-32 text-sm font-semibold" aria-live="polite">
            {formatShortDate(data.start)} – {formatShortDate(addDays(data.start, 6))}
          </p>
          <Button variant="ghost" className={BTN} disabled={navigating} onClick={() => goTo(shiftWeek(data.start, 1))} aria-label="7 días siguientes">
            <ChevronRight aria-hidden />
          </Button>
        </div>
        {data.start !== fromToday && (
          <Button variant="outline" className={BTN} disabled={navigating} onClick={() => goTo(fromToday)}>
            Desde hoy
          </Button>
        )}
        {data.canEdit && data.ok && (
          <Button className="ml-auto h-11 px-3 md:h-9 md:px-4" onClick={() => show({ kind: "assign", prefill: { date: (freeDays(days, today)[0] ?? days[0]).date } })}>
            <Plus aria-hidden />
            Asignar mula
          </Button>
        )}
      </div>

      {!data.ok ? (
        <TurnEmpty title="No se pudieron cargar las mulas" hint="Recarga la página para intentarlo de nuevo." />
      ) : (
        <div aria-busy={navigating} className={navigating ? "space-y-3 opacity-60" : "space-y-3"}>
          {data.holidaysFailed && (
            <p role="status" className="text-sm text-muted-foreground">
              No se pudieron leer los festivos.
            </p>
          )}
          <MuleGrid
            days={data.days}
            today={today}
            actions={{
              canEdit: data.canEdit,
              pending,
              open: (e) => show({ kind: "detail", id: e.id }),
              assign: (prefill) => show({ kind: "assign", prefill }),
              note: (day) => show({ kind: "note", date: day.date }),
              restriction: (date) => show({ kind: "restriction", date }),
              confirmDay: (date) => run(() => confirmMuleDayAction(date)),
              drop,
              dragDisabled: saving || pending || navigating,
              inFlight,
            }}
          />
        </div>
      )}

      <TurnSheet open={shown} onOpenChange={(next) => !next && close()} variant="dialog" size={open?.kind === "restriction" ? "lg" : "sm"} title={title}>
        {open?.kind === "assign" && data.ok ? (
          <MuleAssignForm mules={data.mules} prefill={open.prefill} onDone={close} />
        ) : entry && data.ok ? (
          <MuleDetail key={entry.id} entry={entry} canEdit={data.canEdit} locked={days.some((d) => d.date === entry.date && d.marker !== null)} onDone={close} />
        ) : noteDay ? (
          <MuleNoteForm date={noteDay.date} note={noteDay.note} onDone={close} />
        ) : open?.kind === "restriction" ? (
          <RestrictionDetail date={open.date} />
        ) : null}
      </TurnSheet>
    </div>
  );
}
