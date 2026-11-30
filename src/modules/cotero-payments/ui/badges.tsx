import { AlertTriangle, Copy, SpellCheck, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  RECEIPT_STATUS_LABELS,
  SETTLEMENT_STATUS_LABELS,
  type ReceiptStatus,
  type SettlementStatus,
} from "../domain/settlement-rules";

export const BADGE = "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] leading-none font-semibold";

const RECEIPT_TONES: Record<ReceiptStatus, string> = {
  pending: "bg-warn text-warn-foreground",
  settled: "bg-secondary text-secondary-foreground",
  paid: "bg-ok text-ok-foreground",
};

const SETTLEMENT_TONES: Record<SettlementStatus, string> = {
  open: "bg-warn text-warn-foreground",
  paid: "bg-ok text-ok-foreground",
  annulled: "bg-muted text-muted-foreground",
};

export function ReceiptStatusBadge({ status }: { status: ReceiptStatus }) {
  return <span className={cn(BADGE, RECEIPT_TONES[status])}>{RECEIPT_STATUS_LABELS[status]}</span>;
}

export function SettlementStatusBadge({ status }: { status: SettlementStatus }) {
  return <span className={cn(BADGE, SETTLEMENT_TONES[status])}>{SETTLEMENT_STATUS_LABELS[status]}</span>;
}

const MISMATCH_LABEL = "Valor distinto a la tarifa";

/** The written amount is far from tons times the tariff of that day: the icon alone, its meaning on hover. */
export function MismatchBadge() {
  return (
    <span className={cn(BADGE, "bg-warn text-warn-foreground")} title={MISMATCH_LABEL}>
      <AlertTriangle className="size-3" aria-hidden />
      <span className="sr-only">{MISMATCH_LABEL}</span>
    </span>
  );
}

/** An amount far from the tariff, highlighted in place: the value on a yellow ground with the icon. */
export function MismatchAmount({ amount, expected }: { amount: string; expected: string | null }) {
  const detail = expected ? `${MISMATCH_LABEL}; según la tarifa: ${expected}` : MISMATCH_LABEL;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-warn px-1.5 py-0.5 text-warn-foreground" title={detail}>
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
      {amount}
      <span className="sr-only">. {detail}</span>
    </span>
  );
}

/** A plate or driver the AI read a little differently and the fleet's own was put in its place. */
export function CorrectedBadge() {
  return (
    <span className={cn(BADGE, "bg-ok text-ok-foreground")}>
      <SpellCheck className="size-3" aria-hidden />
      Corregido
    </span>
  );
}

/** The receipt is for a vehicle outside the company fleet. */
export function PrivateVehicleBadge() {
  return <span className={cn(BADGE, "bg-secondary text-secondary-foreground")}>Particular</span>;
}

export function DuplicateBadge({ where }: { where: "database" | "batch" }) {
  return (
    <span className={cn(BADGE, "bg-danger text-danger-foreground")}>
      <Copy className="size-3" aria-hidden />
      {where === "database" ? "Ya está registrado" : "Repetido en esta lista"}
    </span>
  );
}

/** The cédula of an import belongs to a cotero already registered. */
export function KnownCoteroBadge() {
  return (
    <span className={cn(BADGE, "bg-ok text-ok-foreground")}>
      <UserCheck className="size-3" aria-hidden />
      Cotero conocido
    </span>
  );
}
