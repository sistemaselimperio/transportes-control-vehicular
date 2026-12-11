import type { IsoDate } from "@/modules/shared/domain/dates";
import type { BoxFigures } from "./box-balances";
import type { Company } from "./voucher-import";

export interface EntryRow {
  id: number;
  kind: "expense" | "income";
  /** Null for an income. */
  company: Company | null;
  /** Null for a manual entry. */
  voucherNumber: string | null;
  detail: string;
  value: number;
  source: "import" | "manual";
}

/** One box as the detail screen shows it. */
export interface BoxSheet {
  figures: BoxFigures;
  /** The user may edit this box: the owner always, a member only the boxes she created. */
  canEdit: boolean;
  /** The user may open it again once closed: the owner only. */
  canReopen: boolean;
  /** Name of the member who created it; null for the owner's boxes. */
  createdByName: string | null;
  /** The earliest box: the only one whose opening balance is typed by hand. */
  isFirst: boolean;
  /** The typed opening balance (meaningful for the first box only). */
  openingBalance: number | null;
  /** Date of the previous box when it is still open, which blocks closing this one; null otherwise. */
  closeBlockedBy: IsoDate | null;
  entries: EntryRow[];
  /** Quantity counted per denomination. */
  counts: Record<number, number>;
}
