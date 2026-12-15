import { CalendarClock, CircleCheck, CircleSlash, DoorOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { contractAlertLabel, contractAlertShortLabel, type ContractAlert } from "../domain/contract";
import { STATUS_LABELS } from "../domain/employee";

/** Active or retired, in words and with an icon so it never relies on color alone. */
export function EmployeeStatusBadge({ status }: { status: string }) {
  const active = status === "activo";
  const Icon = active ? CircleCheck : CircleSlash;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] leading-none font-semibold", active ? "bg-ok text-ok-foreground" : "bg-muted text-muted-foreground")}>
      <Icon className="size-3" aria-hidden />
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

/** A contract or exit alert; a contract ending within a week or today reads as urgent. */
export function AlertBadge({ alert }: { alert: ContractAlert }) {
  const Icon = alert.kind === "contract-ending" ? CalendarClock : DoorOpen;
  const urgent = alert.days <= 7;
  return (
    <span
      title={contractAlertLabel(alert)}
      className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] leading-none font-semibold", urgent ? "bg-destructive-soft text-destructive" : "bg-warn/60 text-warn-foreground")}
    >
      <Icon className="size-3" aria-hidden />
      {contractAlertShortLabel(alert)}
    </span>
  );
}
