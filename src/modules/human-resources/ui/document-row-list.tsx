"use client";

import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Same small tag as the Empleados and Novedades lists. */
export const ROW_CHIP = "inline-flex items-center rounded-md bg-muted px-1.5 py-1 text-[11px] leading-none font-semibold whitespace-nowrap";

export interface RowColumn {
  label: string;
  /** Tailwind classes that hide the column on narrower viewports, so a desktop never needs the sideways scroll. */
  hide?: string;
  /** A max-width class: the text is cut to it and shown in full on hover. */
  clip?: string;
  /** Digits and dates in tabular figures. */
  num?: boolean;
  /** Shown in capitals, as the employees are written everywhere else. */
  upper?: boolean;
}

export interface DocumentRow {
  id: string;
  /** Group heading this row sits under; rows of one group must be consecutive. */
  group?: string;
  title: string;
  /** Uppercase title, as the employees are written everywhere else. */
  upper?: boolean;
  /** One cell per column, in order. */
  cells: ReadonlyArray<ReactNode>;
  /** The phone card: a subtitle under the title, a status at its right and chips. */
  card: { subtitle?: string; status?: ReactNode; chips?: ReadonlyArray<ReactNode> };
  /** The visible button of the row (always shown) and the menu with the rest. */
  primary?: ReactNode;
  menu?: ReactNode;
}

/** Search box of the lists of the page: filters as you type, no button. */
export function ListSearch({ value, onChange, label, placeholder, className }: { value: string; onChange: (value: string) => void; label: string; placeholder: string; className?: string }) {
  return (
    <label className={cn("relative block", className)}>
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-11 pl-9 md:h-10" />
    </label>
  );
}

/**
 * One line per row in the style of the Empleados list: sticky header and first column, columns that give way by
 * viewport width, group headings, and compact cards on phones.
 */
export function DocumentRowList({ caption, titleLabel, columns, rows, empty }: { caption: string; titleLabel: string; columns: readonly RowColumn[]; rows: readonly DocumentRow[]; empty: string }) {
  if (rows.length === 0) return <div className="panel p-6 text-center text-sm text-muted-foreground">{empty}</div>;
  const hasActions = rows.some((r) => r.primary || r.menu);
  const span = columns.length + 1 + (hasActions ? 1 : 0);

  return (
    <>
      <ul aria-label={caption} className="grid gap-2 md:hidden">
        {rows.map((r, i) => (
          <li key={r.id} className="grid gap-2">
            {r.group && r.group !== rows[i - 1]?.group && <p className="micro-label mt-2 first:mt-0">{r.group}</p>}
            <div className="space-y-1.5 rounded-2xl border bg-card px-3 py-3 shadow-soft">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm font-medium", r.upper && "uppercase")}>{r.title}</p>
                  {r.card.subtitle && <p className="truncate text-xs text-muted-foreground">{r.card.subtitle}</p>}
                </div>
                {r.card.status && <span className="shrink-0">{r.card.status}</span>}
                {r.menu && <span className="-my-1.5 -mr-1.5 shrink-0">{r.menu}</span>}
              </div>
              {r.card.chips && r.card.chips.length > 0 && <div className="flex flex-wrap gap-1.5">{r.card.chips}</div>}
              {r.primary && <div>{r.primary}</div>}
            </div>
          </li>
        ))}
      </ul>

      <div className="panel hidden max-h-[calc(100dvh-20rem)] overflow-auto p-0 md:block">
        <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="text-left">
              <th scope="col" className="micro-label sticky top-0 left-0 z-20 border-r border-b bg-muted px-3 py-3 font-medium whitespace-nowrap">
                {titleLabel}
              </th>
              {columns.map((c) => (
                <th key={c.label} scope="col" className={cn("micro-label sticky top-0 z-10 border-b bg-muted px-3 py-3 font-medium whitespace-nowrap", c.hide)}>
                  {c.label}
                </th>
              ))}
              {hasActions && (
                <th scope="col" className="micro-label sticky top-0 z-10 border-b bg-muted px-3 py-3 text-right font-medium whitespace-nowrap">
                  <span className="sr-only">Acciones</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="[&_td]:border-b">
            {rows.map((r, i) => (
              <RowGroupAndRow key={r.id} row={r} columns={columns} span={span} hasActions={hasActions} newGroup={Boolean(r.group) && r.group !== rows[i - 1]?.group} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function RowGroupAndRow({ row: r, columns, span, hasActions, newGroup }: { row: DocumentRow; columns: readonly RowColumn[]; span: number; hasActions: boolean; newGroup: boolean }) {
  return (
    <>
      {newGroup && (
        <tr>
          <th colSpan={span} scope="colgroup" className="micro-label border-b bg-muted/40 px-3 py-2 text-left font-medium">
            {r.group}
          </th>
        </tr>
      )}
      <tr className="group hover:bg-muted/50">
        <td className="sticky left-0 z-[5] border-r bg-card px-3 py-2.5 group-hover:bg-muted">
          <span className={cn("block max-w-72 truncate font-medium whitespace-nowrap", r.upper && "uppercase")} title={r.title}>
            {r.title}
          </span>
        </td>
        {columns.map((c, i) => {
          const cell = r.cells[i];
          return (
            <td key={c.label} className={cn("px-3 py-2.5 whitespace-nowrap", c.num && "num", c.upper && "uppercase", c.clip && ["truncate", c.clip], c.hide)} title={c.clip && typeof cell === "string" ? cell : undefined}>
              {cell}
            </td>
          );
        })}
        {hasActions && (
          <td className="px-3 py-1.5">
            <div className="flex items-center justify-end gap-1">
              {r.primary}
              {r.menu}
            </div>
          </td>
        )}
      </tr>
    </>
  );
}
