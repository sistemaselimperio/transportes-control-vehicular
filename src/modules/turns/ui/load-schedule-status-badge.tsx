import { cn } from "@/lib/utils";
import type { ScheduleStatus } from "../domain/load-schedule";
import { scheduleStatusMeta } from "./load-schedule-view-model";
import { BADGE_TONE, STATUS_ICONS } from "./turn-status-badge";

/** The status of a scheduled trip: icon, word and tone, never colour alone. */
export function ScheduleStatusBadge({ status }: { status: ScheduleStatus }) {
  const { label, tone, icon } = scheduleStatusMeta(status);
  const Icon = STATUS_ICONS[icon];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-xs leading-none font-medium whitespace-nowrap ring-1 ring-inset", BADGE_TONE[tone])}>
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}
