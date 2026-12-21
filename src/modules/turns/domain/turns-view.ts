/** The views of the enturnamientos page: the requests of the range, and (dispatcher only) the client alerts. */
export const TURNS_VIEWS = ["solicitudes", "alertas"] as const;
export type TurnsViewKey = (typeof TURNS_VIEWS)[number];

export const TURNS_VIEW_LABELS: Record<TurnsViewKey, string> = {
  solicitudes: "Solicitudes",
  alertas: "Alertas",
};

/** Search param that names the view; the requests view is the default and leaves it out. */
export const TURNS_VIEW_PARAM = "vista";

/** The view named by `?vista=`; the alerts only when the user may see them, anything else opens the requests. */
export const parseTurnsView = (value: unknown, canSeeAlerts: boolean): TurnsViewKey =>
  canSeeAlerts && value === "alertas" ? "alertas" : "solicitudes";
