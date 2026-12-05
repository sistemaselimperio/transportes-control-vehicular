import { describe, expect, it } from "vitest";
import {
  assertVehicleAssignable,
  canCancelTurn,
  canCreateTurn,
  canDeleteTurn,
  canEditTurn,
  canManageTurns,
  canViewTurnFile,
  TurnError,
  validateWindow,
  windowStatus,
  type TurnActor,
} from "./turn-rules";

const day = { opensAt: new Date("2026-11-27T12:00:00Z"), closesAt: new Date("2026-11-27T22:00:00Z") };
const BEFORE = new Date("2026-11-27T11:59:59Z");
const INSIDE = new Date("2026-11-27T15:00:00Z");
const AT_CLOSE = new Date("2026-11-27T22:00:00Z");

const admin: TurnActor = { userId: "admin", canAdmin: true, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };
const enturner: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true, requiresClientLocation: false, requiresCompanyPoint: false };
const nobody: TurnActor = { userId: "x", canAdmin: false, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };

describe("windowStatus", () => {
  it("is pending before the window opens", () => expect(windowStatus(day, BEFORE)).toBe("pending"));
  it("is open from the opening instant", () => expect(windowStatus(day, day.opensAt)).toBe("open"));
  it("is open inside the window", () => expect(windowStatus(day, INSIDE)).toBe("open"));
  it("is closed at the closing instant", () => expect(windowStatus(day, AT_CLOSE)).toBe("closed"));
  it("is closed after it", () => expect(windowStatus(day, new Date("2026-11-28T00:00:00Z"))).toBe("closed"));
});

describe("canCreateTurn", () => {
  it("lets an admin enturn at any time", () => {
    for (const now of [BEFORE, INSIDE, AT_CLOSE]) expect(canCreateTurn(admin, day, now)).toBe(true);
  });
  it("lets an enturner enturn only while open", () => {
    expect(canCreateTurn(enturner, day, INSIDE)).toBe(true);
    expect(canCreateTurn(enturner, day, BEFORE)).toBe(false);
    expect(canCreateTurn(enturner, day, AT_CLOSE)).toBe(false);
  });
  it("refuses a user without a flag", () => expect(canCreateTurn(nobody, day, INSIDE)).toBe(false));
});

describe("canCancelTurn / canEditTurn", () => {
  const own = { createdBy: "e1", status: "pendiente" as const };
  const other = { createdBy: "e2", status: "pendiente" as const };
  const assigned = { createdBy: "e1", status: "asignado" as const };
  for (const [name, can] of [["cancel", canCancelTurn], ["edit", canEditTurn]] as const) {
    it(`lets an admin ${name} any pendiente or asignado turn at any time`, () => {
      expect(can(admin, other, day, AT_CLOSE)).toBe(true);
      expect(can(admin, assigned, day, BEFORE)).toBe(true);
    });
    it(`lets an enturner ${name} only her own pending turn while open`, () => {
      expect(can(enturner, own, day, INSIDE)).toBe(true);
      expect(can(enturner, other, day, INSIDE)).toBe(false);
      expect(can(enturner, own, day, AT_CLOSE)).toBe(false);
      expect(can(enturner, own, day, BEFORE)).toBe(false);
    });
    it(`refuses an enturner once the turn is assigned (${name})`, () => {
      expect(can(enturner, assigned, day, INSIDE)).toBe(false);
    });
    it(`refuses a turn without an author to an enturner (${name})`, () => {
      expect(can(enturner, { createdBy: null, status: "pendiente" }, day, INSIDE)).toBe(false);
    });
    it(`refuses a user without a flag (${name})`, () => expect(can(nobody, own, day, INSIDE)).toBe(false));
  }
  it("lets nobody cancel a turn that left or finished", () => {
    for (const status of ["en_camino", "cumplido", "no_cumplido", "cancelado"] as const) {
      expect(canCancelTurn(admin, { createdBy: "e1", status }, day, INSIDE)).toBe(false);
    }
  });
  it("lets an admin edit a turn on the road but not a finished one", () => {
    expect(canEditTurn(admin, { createdBy: "e1", status: "en_camino" }, day, INSIDE)).toBe(true);
    for (const status of ["cumplido", "no_cumplido", "cancelado"] as const) {
      expect(canEditTurn(admin, { createdBy: "e1", status }, day, INSIDE)).toBe(false);
    }
  });
});

describe("canViewTurnFile", () => {
  it("is for an admin and for the user who uploaded it", () => {
    expect(canViewTurnFile(admin, { createdBy: "e2" })).toBe(true);
    expect(canViewTurnFile(enturner, { createdBy: "e1" })).toBe(true);
  });
  it("refuses another enturner, an author-less turn and a user without a flag", () => {
    expect(canViewTurnFile(enturner, { createdBy: "e2" })).toBe(false);
    expect(canViewTurnFile(enturner, { createdBy: null })).toBe(false);
    expect(canViewTurnFile(nobody, { createdBy: "x" })).toBe(false);
  });
});

describe("canManageTurns", () => {
  it("is for admins only", () => {
    expect(canManageTurns(admin)).toBe(true);
    expect(canManageTurns(enturner)).toBe(false);
    expect(canManageTurns(nobody)).toBe(false);
  });
});

describe("validateWindow", () => {
  it("accepts an opening before the closing", () => expect(validateWindow(day.opensAt, day.closesAt)).toBeNull());
  it("rejects an equal or inverted window", () => {
    expect(validateWindow(day.opensAt, day.opensAt)).toMatch(/anterior/);
    expect(validateWindow(day.closesAt, day.opensAt)).toMatch(/anterior/);
  });
  it("rejects an invalid date", () => expect(validateWindow(new Date("nope"), day.closesAt)).not.toBeNull());
});

describe("assertVehicleAssignable", () => {
  it("accepts an active vehicle", () => expect(() => assertVehicleAssignable("ACTIVE")).not.toThrow());
  it.each(["IDLE", "IN_WORKSHOP", "SOLD"])("rejects %s", (status) => {
    expect(() => assertVehicleAssignable(status)).toThrow(TurnError);
  });
});

describe("canDeleteTurn", () => {
  it("lets only an admin delete a turn", () => {
    expect(canDeleteTurn(admin)).toBe(true);
    expect(canDeleteTurn(enturner)).toBe(false);
    expect(canDeleteTurn(nobody)).toBe(false);
  });
});
