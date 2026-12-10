/** The wording and lines of the settlement sheet ("LIQUIDACIÓN DE CARGUE Y DESCARGUE"). */
import type { ReceiptPayUnit } from "./pay-unit";
import { formatVehiclePlate } from "./plates";

const MONTHS = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
] as const;

/** "11 DE NOVIEMBRE". */
export function formatSheetDay(iso: string): string {
  const [, month, day] = iso.split("-").map(Number);
  return `${day} DE ${MONTHS[month - 1]}`;
}

export interface SheetLine {
  day: string;
  /** The vehicle's plate as shown ("TQK-123"); empty when the receipt has none. */
  plate: string;
  /** What the line is paid by: its quantity is tons or bags accordingly ("fixed": none). */
  unit: ReceiptPayUnit;
  /** Null for a fixed value. */
  quantity: number | null;
  /** Null for a fixed value: there is no price per unit. */
  unitPrice: number | null;
  /** What the receipt says: the amount that gets paid. */
  total: number;
}

/**
 * One line per receipt, in the unit it was saved with; without a tariff snapshot the unit price is what the
 * written amount implies. The tons a bag receipt may carry are information and never reach the sheet.
 */
export function settlementSheetLines(
  receipts: ReadonlyArray<{
    date: string;
    vehiclePlate: string;
    payUnit: ReceiptPayUnit;
    tons: number | null;
    bags: number | null;
    tariffPerTon: number | null;
    tariffPerBag: number | null;
    amount: number;
  }>,
): SheetLine[] {
  return receipts.map((r) => {
    const day = formatSheetDay(r.date);
    const plate = formatVehiclePlate(r.vehiclePlate);
    if (r.payUnit === "fixed") return { day, plate, unit: "fixed", quantity: null, unitPrice: null, total: r.amount };
    const unit = r.payUnit === "bag" ? "bag" : "ton";
    const quantity = (unit === "bag" ? r.bags : r.tons) ?? 0;
    const snapshot = unit === "bag" ? r.tariffPerBag : r.tariffPerTon;
    return {
      day,
      plate,
      unit,
      quantity,
      unitPrice: snapshot ?? (quantity > 0 ? Math.round(r.amount / quantity) : 0),
      total: r.amount,
    };
  });
}

/** Tons and bags of the lines, added apart; the fixed-value lines have no quantity and are only counted. */
export function sheetQuantityTotals(lines: readonly SheetLine[]): { tons: number; bags: number; fixed: number } {
  const tons = lines.filter((l) => l.unit === "ton").reduce((sum, l) => sum + (l.quantity ?? 0), 0);
  const bags = lines.filter((l) => l.unit === "bag").reduce((sum, l) => sum + (l.quantity ?? 0), 0);
  return { tons: Math.round(tons * 1000) / 1000, bags: Math.round(bags * 10) / 10, fixed: lines.filter((l) => l.unit === "fixed").length };
}
