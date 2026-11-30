import { cn } from "@/lib/utils";
import { ICON_TONE, StatusIcon } from "./turn-status-badge";
import { statusMeta, summaryItems } from "./turn-view-model";
import type { TurnStatus } from "../domain/turn-status";

/** Counts of the day per status: icon, number and word. */
export function TurnSummary({ turns }: { turns: ReadonlyArray<{ status: TurnStatus }> }) {
  return (
    <ul aria-label="Resumen del día" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {summaryItems(turns).map(({ status, label, count }) => (
        <li key={status} className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2">
          <StatusIcon status={status} className={cn("size-5", ICON_TONE[statusMeta(status).tone])} />
          <span className="num text-lg leading-none font-semibold">{count}</span>
          <span className="min-w-0 text-sm text-muted-foreground">{label}</span>
        </li>
      ))}
    </ul>
  );
}
