"use client";

import { Ban, CheckCheck, CircleCheck, Clock, Lock, NotebookPen, Plus } from "lucide-react";
import { useState } from "react";
import { PlateText } from "@/components/app/plate-text";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { addDays, freeDays, freeDaysTitle, freeMules, groupName, MULE_GROUP_HINTS, MULE_GROUP_LABELS, MULE_GROUPS, type DropIntent, type FreeMule, type Mule, type MuleCellEntry, type MuleDay, type MuleGroup } from "../domain/mule-allotment";
import { coversAllRoads, hasOtherHours, restrictionHours, restrictionScope } from "../domain/cargo-restriction";
import { restrictionDayLabel, useRestrictions } from "./cargo-restriction";
import { MuleChip } from "./mule-chip";
import { Draggable, DropCell, MuleDnd } from "./mule-dnd";

const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const;
const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const ROW_HEAD = "sticky left-0 z-10 px-2 text-center align-middle";
const weekdayName = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];

export interface MuleGridActions {
  canEdit: boolean;
  pending: boolean;
  open: (entry: MuleCellEntry) => void;
  assign: (prefill: { date: string; group?: MuleGroup; vehicleId?: number }) => void;
  note: (day: MuleDay) => void;
  /** Shows where the cargo restriction of the day applies. */
  restriction: (date: string) => void;
  confirmDay: (date: string) => void;
  /** Drag and drop, desktop only. */
  drop: (intent: DropIntent) => void;
  /** No new drag while a change is being saved. */
  dragDisabled: boolean;
  /** The dropped plate not yet in the data. */
  inFlight: DropIntent | null;
}

/** Today is washed, Sundays and holidays recede and are locked; the status colors stay for the mulas. */
const columnTone = (day: MuleDay) => (day.isToday ? "bg-brand-soft" : day.marker ? "bg-background" : undefined);

/** Faint stripes: the cells of a locked day are closed, not empty. */
const LOCKED_CELL = "bg-background bg-[repeating-linear-gradient(135deg,var(--border)_0_1px,transparent_1px_9px)]";

/** The week: from `md` a grid of groups by days with each free mula once below, on phones one day at a time. */
export function MuleGrid({ days, today, actions }: { days: readonly MuleDay[]; today: string; actions: MuleGridActions }) {
  const entries = days.flatMap((d) => Object.values(d.groups).flat());
  const countedDays = freeDays(days, today);
  const hasNotes = days.some((d) => d.note);
  const { byDate } = useRestrictions();
  const hasRestrictions = days.some((d) => byDate[d.date]);
  return (
    <>
      <PhoneDay days={days} actions={actions} />
      <div className="relative hidden overflow-x-auto rounded-xl border bg-card md:block">
        <MuleDnd entries={entries} onDrop={actions.drop}>
        <table className="w-full min-w-[62rem] table-fixed text-sm">
          <caption className="sr-only">Mulas asignadas por grupo y día</caption>
          <thead>
            <tr>
              <td className={cn(ROW_HEAD, "w-24 bg-card")} />
              {days.map((day) => (
                <th key={day.date} scope="col" aria-current={day.isToday ? "date" : undefined} className={cn("px-1.5 pt-3 pb-1 text-center align-middle font-normal", columnTone(day))}>
                  <DayTitle day={day} actions={actions} />
                </th>
              ))}
            </tr>
            <tr className={hasNotes || hasRestrictions ? undefined : "border-b"}>
              <th scope="row" className={cn(ROW_HEAD, "bg-card pt-1 pb-3 text-xs leading-7 font-medium text-muted-foreground")}>
                <span className="sr-only">Estado</span>
              </th>
              {days.map((day) => (
                <td key={day.date} className={cn("px-1.5 pt-1 pb-3 text-center align-middle", columnTone(day))}>
                  <DayStatus day={day} actions={actions} />
                </td>
              ))}
            </tr>
            {hasRestrictions && (
              <tr className={hasNotes ? undefined : "border-b"}>
                <th scope="row" className={cn(ROW_HEAD, "bg-card pb-3 text-xs font-medium text-muted-foreground")}>
                  Restricción
                </th>
                {days.map((day) => (
                  <td key={day.date} className={cn("px-1.5 pb-3 text-center align-top", columnTone(day))}>
                    <DayRestriction day={day} actions={actions} />
                  </td>
                ))}
              </tr>
            )}
            {hasNotes && (
              <tr className="border-b">
                <th scope="row" className={cn(ROW_HEAD, "bg-card pb-3 text-xs font-medium text-muted-foreground")}>
                  Nota
                </th>
                {days.map((day) => (
                  <td key={day.date} className={cn("px-1.5 pb-3 text-center align-middle", columnTone(day))}>
                    {day.note && <DayNote day={day} actions={actions} />}
                  </td>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {MULE_GROUPS.map((group) => (
              <tr key={group} className="border-b">
                <th scope="row" className={cn(ROW_HEAD, "bg-card py-3")}>
                  <GroupLabel group={group} />
                </th>
                {days.map((day) =>
                  day.marker ? (
                    <td key={day.date} className={cn("px-1.5 pt-2 pb-3 text-center align-top", LOCKED_CELL)}>
                      <Cell day={day} group={group} actions={actions} />
                    </td>
                  ) : (
                    <DropCell key={day.date} target={{ kind: "cell", date: day.date, group }} entries={entries} className={cn("px-1.5 pt-2 pb-3 text-center align-top", columnTone(day))}>
                      <Cell day={day} group={group} actions={actions} draggable={actions.canEdit} />
                    </DropCell>
                  ),
                )}
              </tr>
            ))}
            <tr>
              <th scope="row" className={cn(ROW_HEAD, "bg-card py-3 font-medium text-muted-foreground")}>
                Libres
              </th>
              <DropCell target={{ kind: "libres", date: null }} entries={entries} colSpan={days.length} className="px-3 py-4 text-center">
                <FreeWeek free={freeMules(countedDays)} title={countedDays.length > 0 ? freeDaysTitle(countedDays, today) : null} actions={actions} />
              </DropCell>
            </tr>
          </tbody>
        </table>
        </MuleDnd>
      </div>
    </>
  );
}

function PhoneDay({ days, actions }: { days: readonly MuleDay[]; actions: MuleGridActions }) {
  const [selected, setSelected] = useState("");
  // A date that is not shown falls back to today, or to the first day.
  const day = days.find((d) => d.date === selected) ?? days.find((d) => d.isToday) ?? days[0];

  return (
    <div className="space-y-3 md:hidden">
      <div role="group" aria-label="Día" className="grid grid-cols-7 gap-1">
        {days.map((d) => (
          <button
            key={d.date}
            type="button"
            aria-pressed={d.date === day.date}
            aria-current={d.isToday ? "date" : undefined}
            aria-label={`${weekdayName(d.date)} ${formatShortDate(d.date)}${d.marker ? `, ${d.marker.toLowerCase()}` : ""}`}
            onClick={() => setSelected(d.date)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center rounded-lg border text-xs transition-colors motion-reduce:transition-none",
              FOCUS,
              d.isToday && "border-brand",
              d.date === day.date ? "border-primary bg-primary font-semibold text-primary-foreground" : d.marker ? "bg-danger text-danger-foreground" : "bg-card",
            )}
          >
            <span aria-hidden>{weekdayName(d.date)}</span>
            <span aria-hidden className="num text-base leading-5 font-semibold">
              {Number(d.date.slice(8))}
            </span>
          </button>
        ))}
      </div>

      <div className="space-y-3 rounded-xl border bg-card p-4">
        <div className="space-y-3 text-center">
          <DayTitle day={day} actions={actions} />
          <DayStatus day={day} actions={actions} />
          <DayRestriction day={day} actions={actions} />
          {day.note && <DayNote day={day} actions={actions} />}
        </div>
        {/* A locked day only shows what was left on it. */}
        {MULE_GROUPS.filter((group) => !day.marker || day.groups[group].length > 0).map((group) => (
          <section key={group} aria-label={groupName(group)} className="space-y-1 border-t pt-3 text-center">
            <Cell day={day} group={group} actions={actions} heading />
          </section>
        ))}
        {!day.marker && (
          <section aria-label="Libres" className="space-y-1 border-t pt-3 text-center">
            <h3 className="text-sm font-medium text-muted-foreground">Libres</h3>
            <FreeDay day={day} actions={actions} />
          </section>
        )}
      </div>
    </div>
  );
}

function GroupLabel({ group }: { group: MuleGroup }) {
  const hint = MULE_GROUP_HINTS[group];
  return (
    <span className="block font-semibold">
      {MULE_GROUP_LABELS[group]}
      {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
    </span>
  );
}

function DayTitle({ day, actions }: { day: MuleDay; actions: MuleGridActions }) {
  return (
    <div className="relative">
      <p className="flex items-center gap-1.5 justify-center text-left">
        <span className={cn("num text-xl leading-7 font-semibold", (day.isToday || day.marker) && "min-w-9 rounded-md px-1.5 text-center", day.isToday ? "bg-primary text-primary-foreground" : day.marker && "bg-danger text-danger-foreground")}>
          {Number(day.date.slice(8))}
        </span>
        <span className="text-xs leading-tight">
          <span className="block font-medium">{weekdayName(day.date)}</span>
          <span className={cn("block", day.isToday ? "font-medium text-brand" : "text-muted-foreground")}>{day.isToday ? "Hoy" : MONTHS[Number(day.date.slice(5, 7)) - 1]}</span>
        </span>
      </p>
      {!day.note && actions.canEdit && !day.marker && <AddNote day={day} actions={actions} />}
    </div>
  );
}

/** The hours of the cargo restriction, two lines high; pressing them show where it applies. */
function DayRestriction({ day, actions }: { day: MuleDay; actions: MuleGridActions }) {
  const restrictions = useRestrictions().byDate[day.date];
  if (!restrictions) return null;
  return (
    <button
      type="button"
      onClick={() => actions.restriction(day.date)}
      title="Ver dónde aplica"
      aria-label={`Restricción de carga el ${restrictionDayLabel(day.date)}: ${restrictions.map((r) => `${restrictionHours(r)}, ${restrictionScope(r.text).toLowerCase()}`).join("; ")}. Ver dónde aplica`}
      className={cn("mx-auto flex min-h-11 w-fit max-w-full flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-1 text-center text-xs leading-4 transition-colors md:min-h-0 md:px-0 hover:bg-foreground-soft motion-reduce:transition-none", FOCUS)}
    >
      {restrictions.map((r, i) => (
        <span key={i} className="block">
          <span className="num block font-semibold tracking-tight">{restrictionHours(r)}</span>
          <span className="flex items-center justify-center gap-1 text-muted-foreground">
            <Ban className="size-3.5 shrink-0 text-danger-foreground" strokeWidth={2.75} aria-hidden />
            {coversAllRoads(r.text) ? "Vías de la lista" : "Algunas vías"}
          </span>
          {hasOtherHours(r.text) && <span className="block text-muted-foreground">+ otros horarios</span>}
        </span>
      ))}
    </button>
  );
}

/** The day's note; for the admin, the button that edits it. */
function DayNote({ day, actions }: { day: MuleDay; actions: MuleGridActions }) {
  const look = "mx-auto block w-fit max-w-full rounded-md bg-muted px-2 py-1 text-xs leading-4 break-words text-foreground";
  if (!actions.canEdit || day.marker) return <p className={look}>{day.note}</p>;
  return (
    <button
      type="button"
      onClick={() => actions.note(day)}
      title="Editar nota"
      aria-label={`${day.note}. Editar la nota del ${formatShortDate(day.date)}`}
      className={cn(look, "min-h-11 transition-colors hover:bg-foreground-soft motion-reduce:transition-none md:min-h-0", FOCUS)}
    >
      {day.note}
    </button>
  );
}

/** A small icon beside the date, for the days without a note. */
function AddNote({ day, actions }: { day: MuleDay; actions: MuleGridActions }) {
  return (
    <button
      type="button"
      onClick={() => actions.note(day)}
      title="Agregar nota"
      aria-label={`Agregar nota al ${formatShortDate(day.date)}`}
      className={cn("absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground motion-reduce:transition-none md:size-6", FOCUS)}
    >
      <NotebookPen className="size-4 md:size-3.5" aria-hidden />
    </button>
  );
}

/** What is left to confirm that day; for the admin, the button that confirms it all. */
function DayStatus({ day, actions }: { day: MuleDay; actions: MuleGridActions }) {
  const total = MULE_GROUPS.reduce((sum, group) => sum + day.groups[group].length, 0);
  if (day.marker) {
    return (
      <p className="flex min-h-7 items-center justify-center gap-1 text-xs leading-4 font-medium text-danger-foreground">
        <Lock className="size-3 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{day.marker === "FESTIVO" ? day.holidayName || "Festivo" : "Domingo"}</span>
        <span className="sr-only">{day.marker === "FESTIVO" ? ", festivo" : ""}, no se trabaja</span>
      </p>
    );
  }
  if (total === 0) return <p className="text-xs leading-7 text-muted-foreground">Sin asignar</p>;
  if (day.pending === 0) {
    return (
      <p className="flex items-center gap-1 text-xs justify-center leading-7 font-medium text-ok-foreground">
        <CircleCheck className="size-3.5 shrink-0" aria-hidden />
        Confirmado
      </p>
    );
  }
  if (!actions.canEdit) {
    return (
      <p className="flex items-center gap-1 text-xs justify-center leading-7 font-medium text-warn-foreground">
        <Clock className="size-3.5 shrink-0" aria-hidden />
        {day.pending} {day.pending === 1 ? "pendiente" : "pendientes"}
      </p>
    );
  }
  return (
    <Button
      variant="outline"
      className="h-11 gap-1 px-3 text-sm md:h-7 md:px-2 md:text-xs"
      disabled={actions.pending}
      onClick={() => actions.confirmDay(day.date)}
      aria-label={`Confirmar ${day.pending} ${day.pending === 1 ? "mula" : "mulas"} del ${formatShortDate(day.date)}`}
    >
      <CheckCheck className="size-3.5" aria-hidden />
      Confirmar <span className="num">{day.pending}</span>
    </Button>
  );
}

/**
 * `draggable` only on the desktop tree: both trees are mounted and the drag ids must not repeat.
 * `heading` names the group inside the cell, for phones, where there is no row header.
 */
function Cell({ day, group, actions, draggable = false, heading = false }: { day: MuleDay; group: MuleGroup; actions: MuleGridActions; draggable?: boolean; heading?: boolean }) {
  const entries = day.groups[group];
  const editable = actions.canEdit && !day.marker;
  if (day.marker && entries.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="relative flex min-h-11 md:min-h-7 items-center justify-center gap-3">
        {heading && (
          <h3 className="text-sm">
            <GroupLabel group={group} />
          </h3>
        )}
        <p className="num text-xs text-muted-foreground">{entries.length === 0 ? "Sin mulas" : `${entries.length} ${entries.length === 1 ? "mula" : "mulas"}`}</p>
        {editable && (
          <button
            type="button"
            onClick={() => actions.assign({ date: day.date, group })}
            aria-label={`Asignar mula a ${groupName(group)} el ${formatShortDate(day.date)}`}
            className={cn("absolute right-0 flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground motion-reduce:transition-none md:size-7", FOCUS)}
          >
            <Plus className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {entries.map((entry) =>
        draggable ? (
          <Draggable
            key={entry.id}
            id={`chip|${entry.id}`}
            source={{ kind: "chip", id: entry.id, version: entry.version, date: entry.date, group: entry.group, vehicleId: entry.vehicleId, plate: entry.plate }}
            disabled={actions.dragDisabled}
          >
            <MuleChip entry={entry} onOpen={actions.open} />
          </Draggable>
        ) : (
          <MuleChip key={entry.id} entry={entry} onOpen={actions.open} />
        ),
      )}
      {draggable && actions.inFlight && actions.inFlight.kind !== "remove" && actions.inFlight.date === day.date && actions.inFlight.group === group && (
        <p role="status" className="num flex min-h-9 items-center justify-center rounded-lg border border-dashed px-2 text-sm text-muted-foreground">
          <PlateText plate={actions.inFlight.plate} />
          <span className="sr-only">, guardando</span>
        </p>
      )}
    </div>
  );
}

/** "Jue a Dom" for three or more days in a row, "Lun, Mié" otherwise. */
function daysLabel(dates: readonly string[]): string {
  const runs: string[][] = [];
  for (const date of dates) {
    const run = runs.at(-1);
    if (run && addDays(run[run.length - 1], 1) === date) run.push(date);
    else runs.push([date]);
  }
  return runs.map((run) => (run.length > 2 ? `${weekdayName(run[0])} a ${weekdayName(run[run.length - 1])}` : run.map(weekdayName).join(", "))).join(", ");
}

/** The free mulas of the week, each once: the ones free every day, then the rest with their days. */
function FreeWeek({ free, title: everyDay, actions }: { free: readonly FreeMule[]; title: string | null; actions: MuleGridActions }) {
  if (everyDay === null) return <p className="text-sm text-muted-foreground">No quedan días para asignar.</p>;
  if (free.length === 0) return <p className="text-sm text-muted-foreground">No quedan mulas libres.</p>;
  const parts = [
    { title: everyDay, items: free.filter((f) => f.everyDay) },
    { title: "Libres solo unos días", items: free.filter((f) => !f.everyDay) },
  ].filter((part) => part.items.length > 0);
  return (
    <div className="flex flex-wrap items-start justify-center gap-x-12 gap-y-4">
      {parts.map(({ title, items }) => (
        <section key={title} aria-label={title} className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {title} <span className="num">({items.length})</span>
          </p>
          <ul className="flex flex-wrap justify-center gap-1.5">
            {items.map(({ mule, dates, everyDay: always }) => {
              const plate = <FreePlate mule={mule} date={dates[0]} days={always ? undefined : daysLabel(dates)} actions={actions} />;
              return (
                <li key={mule.id}>
                  {actions.canEdit ? (
                    <Draggable id={`free|${mule.id}`} source={{ kind: "free", date: dates[0], vehicleId: mule.id, plate: mule.plate }} disabled={actions.dragDisabled}>
                      {plate}
                    </Draggable>
                  ) : (
                    plate
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The free mulas of the day a phone shows. */
function FreeDay({ day, actions }: { day: MuleDay; actions: MuleGridActions }) {
  if (day.free.length === 0) return <p className="text-xs leading-7 text-muted-foreground">Ninguna</p>;
  return (
    <ul className="flex flex-wrap justify-center gap-1.5">
      {day.free.map((mule) => (
        <li key={mule.id}>
          <FreePlate mule={mule} date={day.date} actions={actions} />
        </li>
      ))}
    </ul>
  );
}

/** A free plate; for the admin, the button that opens the assign form from `date`. */
function FreePlate({ mule, date, days, actions }: { mule: Mule; date: string; days?: string; actions: MuleGridActions }) {
  const look = "flex items-center gap-1.5 rounded-lg border bg-card px-2.5 text-sm whitespace-nowrap";
  const text = (
    <>
      <span className="num font-medium">
        <PlateText plate={mule.plate} />
      </span>
      {days && <span className="text-xs text-muted-foreground">{days}</span>}
    </>
  );
  if (!actions.canEdit) return <span className={cn(look, "min-h-9")}>{text}</span>;
  return (
    <button
      type="button"
      onClick={() => actions.assign({ date, vehicleId: mule.id })}
      className={cn(look, "min-h-11 transition-colors hover:border-input hover:bg-muted motion-reduce:transition-none md:min-h-9", FOCUS)}
    >
      {text}
      <span className="sr-only">, libre. Asignar desde el {formatShortDate(date)}</span>
    </button>
  );
}
