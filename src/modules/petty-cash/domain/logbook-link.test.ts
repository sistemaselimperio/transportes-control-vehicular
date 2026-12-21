import { describe, expect, it } from "vitest";
import { logbookLinkBlocker, parseLogbookDuplicate, sharedNote } from "./logbook-link";

describe("sharedNote", () => {
  it("names the other plates the expense was shared with", () => {
    expect(sharedNote(["SKI-298", "JSL-828"])).toBe("Compartido con SKI-298, JSL-828");
  });

  it("is null when nothing is shared", () => {
    expect(sharedNote([])).toBeNull();
  });
});

const eligible = { fleetVehicle: true, value: 45_000 } as const;

describe("logbookLinkBlocker", () => {
  it("lets an expense of a fleet vehicle with a value through", () => {
    expect(logbookLinkBlocker(eligible)).toBeNull();
  });

  it("needs a fleet vehicle", () => {
    expect(logbookLinkBlocker({ ...eligible, fleetVehicle: false })).toMatch(/vehículo de la flota/);
  });

  it("needs a value", () => {
    expect(logbookLinkBlocker({ ...eligible, value: null })).toMatch(/valor/);
    expect(logbookLinkBlocker({ ...eligible, value: 0 })).toMatch(/valor/);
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
