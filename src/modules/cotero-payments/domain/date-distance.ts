const DAY_MS = 86_400_000;
const MAX_DAYS = 366;

const toUtc = (iso: string): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
};

/**
 * A receipt date more than a year away from `today` (both ISO days): most likely a misread year
 * ("26" taken as 2016). Only a warning; a blank or unreadable date is judged elsewhere.
 */
export function isFarFromToday(date: string, today: string): boolean {
  const a = toUtc(date);
  const b = toUtc(today);
  if (a === null || b === null) return false;
  return Math.abs(a - b) / DAY_MS > MAX_DAYS;
}
