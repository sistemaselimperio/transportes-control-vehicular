/**
 * Date helpers of the documents, as the legacy app wrote them. They read the local clock on purpose:
 * the texts are built in the browser of the person generating the document.
 */

const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export const MONTHS_LONG = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

export function monthLong(index: number): string {
  return MONTHS_LONG[index] ?? "";
}

/** "2026-08-15" as a local date (no timezone shift). */
export function parseDate(iso: string): Date {
  const parts = iso.split("-").map(Number);
  return new Date(parts[0] ?? 1970, (parts[1] ?? 1) - 1, parts[2] ?? 1);
}

function toISO(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

export function todayISO(): string {
  return toISO(new Date());
}

/** "15/ago/2026"; a dash when there is no date. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = parseDate(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${(MONTHS_SHORT[d.getMonth()] ?? "").toLowerCase()}/${d.getFullYear()}`;
}

/** Calendar days between two dates, both included (never negative). */
export function calendarDaysInclusive(startISO: string, endISO: string): number {
  const ms = parseDate(endISO).getTime() - parseDate(startISO).getTime();
  return Math.max(0, Math.round(ms / 86_400_000) + 1);
}
