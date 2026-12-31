/**
 * The views of the enturnamientos page: the requests of the range, the client alerts (dispatcher only),
 * the loading schedule (admin and loader) and the allotment of mulas (everyone).
 */
export const TURNS_VIEWS = ["solicitudes", "alertas", "programacion", "mulas"] as const;
export type TurnsViewKey = (typeof TURNS_VIEWS)[number];

export const TURNS_VIEW_LABELS: Record<TurnsViewKey, string> = {
  solicitudes: "Solicitudes",
  alertas: "Alertas",
  programacion: "Programación",
  mulas: "Mulas",
};

/** Search param that names the view; the requests view is the default and leaves it out. */
export const TURNS_VIEW_PARAM = "vista";

/** The views the user has, in tab order: the requests and the mulas are everyone's. */
export const turnsViews = (has: { alerts: boolean; schedule: boolean }): TurnsViewKey[] =>
  TURNS_VIEWS.filter((key) => key === "solicitudes" || key === "mulas" || (key === "alertas" ? has.alerts : has.schedule));

/** The view named by `?vista=` when the user has it; anything else opens the requests. */
export const parseTurnsView = (value: unknown, available: readonly TurnsViewKey[]): TurnsViewKey =>
  available.find((key) => key === value) ?? "solicitudes";
