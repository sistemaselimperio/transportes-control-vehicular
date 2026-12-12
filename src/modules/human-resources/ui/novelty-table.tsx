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
