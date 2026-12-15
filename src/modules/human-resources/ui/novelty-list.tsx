"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const EMPLOYEES_PATH = "/recursos-humanos/empleados";

const CHIP = "num inline-flex items-center rounded-md bg-muted px-1.5 py-1 text-[11px] leading-none font-semibold whitespace-nowrap";

export const NOVELTY_CHIP = CHIP;

const OPEN_LINK = "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50";

export interface NoveltyColumn {
  label: string;
  /** Tailwind classes that hide the column on narrower viewports, so a desktop never needs the sideways scroll. */
  hide?: string;
  /** A max-width class: the text is cut to it and shown in full on hover. */
  clip?: string;
  /** Digits and dates in tabular figures. */
  num?: boolean;
}

export interface NoveltyListRow {
  id: string;
  employeeId: string;
  /** The employee's full name. */
  name: string;
  /** One cell per column, in order; text of a `clip` column is also its tooltip. */
  cells: ReadonlyArray<ReactNode>;
  card: { subtitle?: string; status?: ReactNode; chips: ReadonlyArray<ReactNode> };
  actions?: ReactNode;
}

/**
 * A list of novelties in the style of the Empleados list: one line per row with a sticky header and name,
 * columns that give way by viewport width, and compact cards on phones.
 */
export function NoveltyList({ caption, columns, rows, empty }: { caption: string; columns: readonly NoveltyColumn[]; rows: readonly NoveltyListRow[]; empty: string }) {
  if (rows.length === 0) return <div className="panel p-6 text-center text-sm text-muted-foreground">{empty}</div>;
  const hasActions = rows.some((r) => r.actions);

  return (
    <>
      <ul aria-label={caption} className="grid gap-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="relative space-y-1.5 rounded-2xl border bg-card px-3 py-3 shadow-soft">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Link href={`${EMPLOYEES_PATH}/${r.employeeId}`} className={cn("block truncate text-sm font-medium uppercase", OPEN_LINK)}>
                  {r.name}
                </Link>
                {r.card.subtitle && <p className="truncate text-xs text-muted-foreground">{r.card.subtitle}</p>}
              </div>
              {r.card.status && <span className="shrink-0">{r.card.status}</span>}
            </div>
            {r.card.chips.length > 0 && <div className="flex flex-wrap gap-1.5">{r.card.chips}</div>}
            {r.actions && <div className="relative">{r.actions}</div>}
          </li>
        ))}
      </ul>

      <div className="panel hidden max-h-[calc(100dvh-20rem)] overflow-auto p-0 md:block">
        <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="text-left">
              <th scope="col" className="micro-label sticky top-0 left-0 z-20 border-r border-b bg-muted px-3 py-3 font-medium whitespace-nowrap">
                Empleado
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
            {rows.map((r) => (
              <tr key={r.id} className="group hover:bg-muted/50">
                <td className="sticky left-0 z-[5] border-r bg-card px-3 py-3 group-hover:bg-muted">
                  <Link href={`${EMPLOYEES_PATH}/${r.employeeId}`} className="block font-medium whitespace-nowrap text-foreground uppercase hover:underline">
                    {r.name}
                  </Link>
                </td>
                {columns.map((c, i) => {
                  const cell = r.cells[i];
                  return (
                    <td key={c.label} className={cn("px-3 py-3 whitespace-nowrap", c.num && "num", c.clip && ["truncate", c.clip], c.hide)} title={c.clip && typeof cell === "string" ? cell : undefined}>
                      {cell}
                    </td>
                  );
                })}
                {hasActions && <td className="px-3 py-2">{r.actions}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
