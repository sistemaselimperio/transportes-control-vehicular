import { describe, expect, it } from "vitest";
import { ALERT_THRESHOLD_DAYS, computeClientAlerts } from "./client-alerts";

describe("computeClientAlerts", () => {
  const today = "2026-11-19";

  it("uses a fixed 13-day threshold", () => {
    expect(ALERT_THRESHOLD_DAYS).toBe(13);
  });

  it("alerts clients whose last arrival is 13 or more days old, most overdue first", () => {
    const alerts = computeClientAlerts(
      [
        { id: 1, name: "Reciente", nit: null, lastArrivalDate: "2026-11-10" },
        { id: 2, name: "Justo", nit: null, lastArrivalDate: "2026-11-06" },
        { id: 3, name: "Muy atrasado", nit: "123456", lastArrivalDate: "2026-09-01" },
        { id: 4, name: "Atrasado", nit: null, lastArrivalDate: "2026-10-20" },
      ],
      today,
    );
    expect(alerts.map((a) => [a.id, a.daysSince])).toEqual([
      [3, 79],
      [4, 30],
      [2, 13],
    ]);
  });

  it("does not alert 12 days", () => {
    expect(computeClientAlerts([{ id: 1, name: "A", nit: null, lastArrivalDate: "2026-11-07" }], today)).toEqual([]);
  });

  it("does not alert clients without arrivals", () => {
    expect(computeClientAlerts([{ id: 1, name: "Nuevo", nit: null, lastArrivalDate: null }], today)).toEqual([]);
  });

  it("does not alert a client whose last arrival is still ahead", () => {
    expect(computeClientAlerts([{ id: 1, name: "Futuro", nit: null, lastArrivalDate: "2026-12-01" }], today)).toEqual([]);
  });

  it("breaks ties by name", () => {
    const alerts = computeClientAlerts(
      [
        { id: 1, name: "Zeta", nit: null, lastArrivalDate: "2026-10-01" },
        { id: 2, name: "Alfa", nit: null, lastArrivalDate: "2026-10-01" },
      ],
      today,
    );
    expect(alerts.map((a) => a.name)).toEqual(["Alfa", "Zeta"]);
  });
});
