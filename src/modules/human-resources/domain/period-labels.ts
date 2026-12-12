/** Names of the quincenas, as the legacy reports and the dashboard write them. */
import { MONTHS_LONG } from "./document-dates";

function parts(key: string): { y: string; m: string; half: string } {
  const [y = "1970", m = "01", half = "Q1"] = key.split("-");
  return { y, m, half };
}

/** "Quincena 1 — Agosto 2026" */
export function periodLabelLong(key: string): string {
  const { y, m, half } = parts(key);
  return `Quincena ${half === "Q1" ? "1" : "2"} — ${MONTHS_LONG[Number(m) - 1] ?? ""} ${y}`;
}

export function periodYear(key: string): number {
  return Number(parts(key).y);
}

/** "Reporte_Novedades_Quincena_2_Agosto_2026.xlsx" */
export function reportFileName(key: string): string {
  const { y, m, half } = parts(key);
  return `Reporte_Novedades_Quincena_${half === "Q1" ? 1 : 2}_${MONTHS_LONG[Number(m) - 1] ?? ""}_${y}.xlsx`;
}
