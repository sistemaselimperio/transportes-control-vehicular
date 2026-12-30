import { Ban, CircleCheck, Clock, Route, Truck, XCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TurnStatus } from "../domain/turn-status";
import { statusMeta, type StatusIconKey, type StatusTone } from "./turn-view-model";

export const STATUS_ICONS: Record<StatusIconKey, LucideIcon> = {
  clock: Clock,
  truck: Truck,
  route: Route,
  check: CircleCheck,
  x: XCircle,
  ban: Ban,
};

/** Soft pill per tone, from the app's semantic tokens. */
export const BADGE_TONE: Record<StatusTone, string> = {
  warning: "bg-warn text-warn-foreground ring-warn-foreground/25",
  info: "bg-card text-chart-2 ring-chart-2/40",
  progress: "bg-brand text-brand-foreground ring-brand",
  success: "bg-ok text-ok-foreground ring-ok-foreground/25",
  danger: "bg-danger text-danger-foreground ring-danger-foreground/25",
  muted: "bg-muted text-muted-foreground ring-border",
};

/** Icon-only tint for the summary strip. */
export const ICON_TONE: Record<StatusTone, string> = {
  warning: "text-warn-foreground",
  info: "text-chart-2",
  progress: "text-brand",
  success: "text-ok-foreground",
  danger: "text-danger-foreground",
  muted: "text-muted-foreground",
};

export function StatusIcon({ status, className }: { status: TurnStatus; className?: string }) {
  const Icon = STATUS_ICONS[statusMeta(status).icon];
  return <Icon aria-hidden className={cn("size-4 shrink-0", className)} />;
}

/** The status of a request: icon, word and tone, never colour alone. */
export function TurnStatusBadge({ status }: { status: TurnStatus }) {
  const { label, tone } = statusMeta(status);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-xs leading-none font-medium whitespace-nowrap ring-1 ring-inset", BADGE_TONE[tone])}>
      <StatusIcon status={status} className="size-3.5" />
      {label}
    </span>
  );
}
