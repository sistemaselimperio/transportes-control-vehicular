/** Pure view logic of the enturnamientos screen: labels, tones, counts and filters. No React here. */
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { STATUS_LABELS, TURN_STATUSES, type TurnStatus } from "../domain/turn-status";
import { kgToTons, parseWeightKg } from "../domain/remission";
import { formatBogotaClock } from "../domain/turn-window";

export type StatusTone = "warning" | "info" | "progress" | "success" | "danger" | "muted";
export type StatusIconKey = "clock" | "truck" | "route" | "check" | "x" | "ban";

export interface StatusMeta {
  label: string;
  tone: StatusTone;
  icon: StatusIconKey;
}

const META: Record<TurnStatus, Omit<StatusMeta, "label">> = {
  pendiente: { tone: "warning", icon: "clock" },
  asignado: { tone: "info", icon: "truck" },
  en_camino: { tone: "progress", icon: "route" },
  cumplido: { tone: "success", icon: "check" },
  no_cumplido: { tone: "danger", icon: "x" },
  cancelado: { tone: "muted", icon: "ban" },
};

export function statusMeta(status: TurnStatus): StatusMeta {
  return { label: STATUS_LABELS[status], ...META[status] };
}

/** The needed hour for the screen, or "Sin hora" when the request has none. */
export function hourLabel(neededAt: Date | null): string {
  return neededAt ? formatBogotaClock(neededAt) : "Sin hora";
}

/** "lunes, 30 de noviembre de 2026" from "2026-11-30"; the raw text when it is not a date. */
export function formatDayHeading(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d));
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

/** The statuses the day summary counts (cancelled requests are not part of the day). */
export const SUMMARY_STATUSES = ["pendiente", "asignado", "en_camino", "cumplido", "no_cumplido"] as const satisfies readonly TurnStatus[];

const SUMMARY_LABELS: Record<(typeof SUMMARY_STATUSES)[number], string> = {
  pendiente: "Pendientes",
  asignado: "Asignadas",
  en_camino: "En camino",
  cumplido: "Cumplidas",
  no_cumplido: "No cumplidas",
};

export function countByStatus(turns: ReadonlyArray<{ status: TurnStatus }>): Record<TurnStatus, number> {
  const counts = Object.fromEntries(TURN_STATUSES.map((s) => [s, 0])) as Record<TurnStatus, number>;
  for (const turn of turns) counts[turn.status] += 1;
  return counts;
}

export function summaryItems(turns: ReadonlyArray<{ status: TurnStatus }>) {
  const counts = countByStatus(turns);
  return SUMMARY_STATUSES.map((status) => ({ status, label: SUMMARY_LABELS[status], count: counts[status] }));
}

export type TurnFilter = "activas" | "todas" | (typeof SUMMARY_STATUSES)[number];

export const DEFAULT_TURN_FILTER: TurnFilter = "activas";

export const TURN_FILTERS: ReadonlyArray<{ key: TurnFilter; label: string }> = [
  { key: "activas", label: "Activas" },
  { key: "todas", label: "Todas" },
  ...SUMMARY_STATUSES.map((status) => ({ key: status, label: SUMMARY_LABELS[status] })),
];

const ACTIVE: readonly TurnStatus[] = ["pendiente", "asignado", "en_camino"];

export function filterTurns<T extends { status: TurnStatus }>(turns: readonly T[], filter: TurnFilter): T[] {
  if (filter === "todas") return [...turns];
  if (filter === "activas") return turns.filter((t) => ACTIVE.includes(t.status));
  return turns.filter((t) => t.status === filter);
}

/** Whether a vehicle of `capacity` tons carries `weightTons`, with the sentence for the screen. */
export function capacityFit(capacity: number, weightTons: number | null): { fits: boolean | null; text: string } {
  if (weightTons === null) return { fits: null, text: "Sin peso para comparar" };
  if (capacity >= weightTons) return { fits: true, text: "Cabe la carga" };
  const missing = Math.round((weightTons - capacity) * 100) / 100;
  return { fits: false, text: `Falta ${formatCapacityTons(missing)}` };
}

/** "Libre" or until when the vehicle is occupied by another trip. */
export function availabilityLabel(busyUntil: Date | null): { busy: boolean; text: string } {
  return busyUntil ? { busy: true, text: `Ocupado hasta ${formatBogotaClock(busyUntil)}` } : { busy: false, text: "Libre" };
}

// No trailing zeros: the remissions print kilograms with a comma for thousands ("5,000.00 kg"), so "5,000 t" would read as five thousand.
const TONS_FORMAT = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

/** "5 t" / "4,2 t" for the kilograms typed in the weight field; null when it is blank or not a valid weight. */
export function formatWeightTons(rawKg: string): string | null {
  const kg = parseWeightKg(rawKg);
  return kg === null ? null : `${TONS_FORMAT.format(kgToTons(kg))} t`;
}

export interface ReviewValues {
  remissionNumber: string;
  address: string;
  weightKg: string;
}

/** Which AI-filled values the user changed since the reading (a value the AI left blank is never "edited"). */
export function editedFields(ai: ReviewValues | null, current: ReviewValues): Record<keyof ReviewValues, boolean> {
  const changed = (key: keyof ReviewValues) => ai !== null && ai[key].trim() !== "" && ai[key].trim() !== current[key].trim();
  return { remissionNumber: changed("remissionNumber"), address: changed("address"), weightKg: changed("weightKg") };
}

export type RemissionCheckState = "idle" | "checking" | "available" | "taken";

/** What to tell the user about the remission number: only an exact, finished check says "available". */
export function remissionCheckState(input: { value: string; checking: boolean; taken: string | null; checkedNumber: string | null }): RemissionCheckState {
  const value = input.value.trim();
  if (value === "") return "idle";
  if (input.checking) return "checking";
  if (input.taken) return "taken";
  return input.checkedNumber !== null && input.checkedNumber === value ? "available" : "idle";
}
