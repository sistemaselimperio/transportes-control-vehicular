import { describe, expect, it } from "vitest";
import { LOGBOOK_LINK_START_DATE, logbookLinkBlocker, parseLogbookDuplicate } from "./logbook-link";

const eligible = { ledgerDate: "2026-12-15", fleetVehicle: true, value: 45_000, needsReview: false } as const;

describe("logbookLinkBlocker", () => {
  it("starts at the rollout cutoff", () => {
    expect(LOGBOOK_LINK_START_DATE).toBe("2026-12-15");
  });

  it("lets an expense of a fleet vehicle with a value through", () => {
    expect(logbookLinkBlocker(eligible)).toBeNull();
    expect(logbookLinkBlocker({ ...eligible, ledgerDate: "2027-01-02" })).toBeNull();
  });

  it("refuses ledgers dated before the cutoff", () => {
    expect(logbookLinkBlocker({ ...eligible, ledgerDate: "2026-12-14" })).toMatch(/planilla/i);
  });

  it("needs a fleet vehicle", () => {
    expect(logbookLinkBlocker({ ...eligible, fleetVehicle: false })).toMatch(/vehículo de la flota/);
  });

  it("needs a value", () => {
    expect(logbookLinkBlocker({ ...eligible, value: null })).toMatch(/valor/);
    expect(logbookLinkBlocker({ ...eligible, value: 0 })).toMatch(/valor/);
  });

  it("refuses an expense that still needs review", () => {
    expect(logbookLinkBlocker({ ...eligible, needsReview: true })).toMatch(/revis/i);
  });
});

describe("parseLogbookDuplicate", () => {
  it("reads the user's answer to the duplicate question", () => {
    expect(parseLogbookDuplicate("")).toBeNull();
    expect(parseLogbookDuplicate("create")).toEqual({ action: "create" });
    expect(parseLogbookDuplicate("link:12")).toEqual({ action: "link", serviceId: 12 });
  });

  it("ignores anything else", () => {
    expect(parseLogbookDuplicate("link:")).toBeNull();
    expect(parseLogbookDuplicate("link:-3")).toBeNull();
    expect(parseLogbookDuplicate("link:abc")).toBeNull();
    expect(parseLogbookDuplicate("drop table")).toBeNull();
  });
});
