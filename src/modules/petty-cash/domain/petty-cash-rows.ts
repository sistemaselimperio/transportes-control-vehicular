import type { IsoDate } from "@/modules/shared/domain/dates";
import type { ResponsibilityType } from "./expense";
import type { ServiceKind } from "./logbook-link";
import type { LedgerBalance } from "./ledger-balances";

export type EfkSource = "manual" | "syscafe";

/** An EFK of SysCafé that no expense carries yet: what the reconciliation screen lists. */
export interface PendingEfkRow {
  /** Without leading zeros. */
  number: string;
  date: IsoDate;
  /** Digits only. */
  nit: string;
  value: number;
  detail: string;
  plates: string[];
}

/** An expense of the user without EFK, a candidate to be assigned one. */
export interface ExpenseWithoutEfkRow {
  id: number;
  detail: string;
  nit: string | null;
  value: number | null;
  vehicleLabel: string | null;
  /** The other plates the expense is shared with. */
  extraVehicles: string[];
  supplierName: string | null;
  ledgerNumber: number;
  /** The day it was registered, Bogotá time. */
  registeredOn: IsoDate;
}

/** What the "Conciliar EFK" dialog shows. */
export interface EfkReviewData {
  efks: PendingEfkRow[];
  expenses: ExpenseWithoutEfkRow[];
}

export interface ExpenseRow {
  id: number;
  detail: string;
  invoiceNumber: string | null;
  /** Code or reference typed by hand. */
  efk: string | null;
  /** Who set `efk`: a person ("manual") or the SysCafé sync ("syscafe"); null on legacy rows and without EFK. */
  efkSource: EfkSource | null;
  /** The issuing supplier's NIT, digits only; shown with `formatNit`. Null until an AI import is reviewed. */
  nit: string | null;
  /** Name of the issuing supplier. */
  supplierName: string | null;
  /** The party the invoice is billed to. */
  company: string | null;
  responsibilityType: ResponsibilityType | null;
  /** Set while the linked fleet vehicle exists. */
  vehicleId: number | null;
  vehicleLabel: string | null;
  /** The other fleet plates the expense is for, in order; the value is not split among them. */
  extraVehicles: string[];
  /** Null counts as zero in the totals. */
  value: number | null;
  attachment: { name: string; mimeType: string } | null;
  needsReview: boolean;
  possibleDuplicate: boolean;
  /** The maintenance entry this expense was sent to ("A bitácora"); null when it was not. Only the edit form reads it. */
  logbook: { kind: ServiceKind; km: number | null } | null;
}

/** One ledger with its derived balances and expenses: what the sheet screen shows. */
export interface LedgerSheet {
  balance: LedgerBalance;
  expenses: ExpenseRow[];
  /** The earliest ledger: its opening balance is typed by hand, so its form shows the field. */
  isFirst: boolean;
  /** Every ledger of the user, to tell whether an edited date makes this one the first. */
  ledgerKeys: Array<{ id: number; date: IsoDate }>;
}

/** An issuing supplier known by its NIT. */
export interface SupplierRow {
  nit: string;
  supplierName: string | null;
  responsibilityType: ResponsibilityType | null;
}

/** A fleet vehicle the expense form suggests. */
export interface VehicleOption {
  plate: string;
  className: string;
  /** Sold vehicles accept no logbook entries. */
  sold: boolean;
}

/** An owner (company or person) an invoice can be billed to. */
export interface OwnerOption {
  id: number;
  name: string;
}

export interface LedgerFigures {
  initialBalance: number;
  ledgers: Array<{ id: number; number: number; date: IsoDate; compenseAmount: number; expensesTotal: number }>;
}
