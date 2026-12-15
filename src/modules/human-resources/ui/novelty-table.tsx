import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The table frame of the novelty lists: a panel with a scrolling table, headed by `headers`, and a message when empty. */
export function NoveltyTable({ caption, headers, empty, isEmpty, minWidth = "44rem", children }: { caption: string; headers: readonly string[]; empty: string; isEmpty: boolean; minWidth?: string; children: ReactNode }) {
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b bg-muted/60 text-left">
            {headers.map((h) => (
              <th key={h} scope="col" className={cn("micro-label px-4 py-3 font-medium", h === "Acciones" && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {children}
          {isEmpty && (
            <tr>
              <td colSpan={headers.length} className="px-4 py-8 text-center text-sm text-muted-foreground">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

type Tone = "ok" | "warn" | "muted" | "info";

const TONES: Record<Tone, string> = {
  ok: "bg-ok text-ok-foreground",
  warn: "bg-warn/60 text-warn-foreground",
  muted: "bg-muted text-muted-foreground",
  info: "bg-secondary text-foreground",
};

/** A status in words (never color alone). */
export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex rounded-md px-1.5 py-1 text-[11px] leading-none font-semibold", TONES[tone])}>{children}</span>;
}

export const incapacityTone = (status: string): Tone => (status === "Activa" ? "ok" : status === "Programada" ? "warn" : "muted");
export const licenseTone = (status: string): Tone => (status === "Activa" ? "ok" : status === "Próxima" ? "warn" : "muted");
export const vacationTone = (status: string): Tone => (status === "En curso" ? "info" : status === "Programada" ? "warn" : "muted");

/** The frame of a one-line-row list: rows divided inside one panel on desktop, separate cards on phones. */
export function RecordList({ caption, empty, isEmpty, children }: { caption: string; empty: string; isEmpty: boolean; children: ReactNode }) {
  if (isEmpty) return <div className="panel p-6 text-center text-sm text-muted-foreground">{empty}</div>;
  return (
    <ul aria-label={caption} className="grid gap-2 md:block md:divide-y md:overflow-hidden md:rounded-2xl md:border md:bg-card">
      {children}
    </ul>
  );
}

/**
 * One record on one line (a compact card on phones), in the style of the Principal and Empleados lists:
 * uppercase title, status chip, dates, days, a truncated detail (full text on hover) and the row actions.
 */
export function RecordRow({ title, status, dates, days, detail, extra, actions, muted }: { title: string; status?: ReactNode; dates?: ReactNode; days?: number | null; detail?: string | null; extra?: ReactNode; actions?: ReactNode; muted?: boolean }) {
  return (
    <li className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm max-md:rounded-2xl max-md:border max-md:bg-card max-md:p-3 max-md:shadow-soft md:px-4 md:py-2", muted && "text-muted-foreground")}>
      <span className="min-w-0 truncate font-medium uppercase max-md:flex-1 md:w-56 md:shrink-0" title={title}>
        {title}
      </span>
      <span className={cn("shrink-0 md:w-24", !status && "max-md:hidden")}>{status}</span>
      <span aria-hidden className="hidden h-0 basis-full max-md:block" />
      {dates && <span className="num whitespace-nowrap md:w-44 md:shrink-0">{dates}</span>}
      {days !== undefined && days !== null && <span className="num shrink-0 rounded-md border px-1.5 py-0.5 text-xs md:w-12 md:text-center">{days} d</span>}
      <span className={cn("min-w-0 truncate text-muted-foreground max-md:basis-full md:flex-1", !detail && "max-md:hidden")} title={detail ?? undefined}>
        {detail}
      </span>
      {extra}
      {actions && <div className="max-md:w-full md:ml-auto">{actions}</div>}
    </li>
  );
}
