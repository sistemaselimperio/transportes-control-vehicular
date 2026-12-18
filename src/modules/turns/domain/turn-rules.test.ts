import { describe, expect, it } from "vitest";
import {
  assertVehicleAssignable,
  canCancelTurn,
  canCreateTurn,
  canDeleteTurn,
  canEditTurn,
  canManageTurns,
  canViewTurnFile,
  closeDayWindowNow,
  closeEarlyWindowNow,
  creationOrigin,
  jornadaStatus,
  openWindowOrigin,
  TurnError,
  validateWindow,
  windowStatus,
  type DatedJornada,
  type TurnActor,
} from "./turn-rules";

// Same-day window 07:00-17:00 Bogotá on Friday 2026-11-27; the anticipada one is Thursday 07:00-17:00.
const day: DatedJornada = {
  date: "2026-11-27",
  opensAt: new Date("2026-11-27T12:00:00Z"),
  closesAt: new Date("2026-11-27T22:00:00Z"),
  dayWindowEnabled: true,
  earlyOpensAt: new Date("2026-11-26T12:00:00Z"),
  earlyClosesAt: new Date("2026-11-26T22:00:00Z"),
};
const EARLY_OPEN = new Date("2026-11-26T15:00:00Z");
const EARLY_BEFORE = new Date("2026-11-26T11:00:00Z");
const BETWEEN = new Date("2026-11-27T04:00:00Z"); // 23:00 Bogotá the evening before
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

describe("openWindowOrigin", () => {
  it("is anticipada while the early window is open", () => expect(openWindowOrigin(day, EARLY_OPEN)).toBe("anticipada"));
  it("is del_dia while the same-day window is open", () => expect(openWindowOrigin(day, INSIDE)).toBe("del_dia"));
  it("is null between the two windows and after them", () => {
    expect(openWindowOrigin(day, BETWEEN)).toBeNull();
    expect(openWindowOrigin(day, AT_CLOSE)).toBeNull();
    expect(openWindowOrigin(day, EARLY_BEFORE)).toBeNull();
  });
  it("ignores the same-day window when it is disabled", () => {
    expect(openWindowOrigin({ ...day, dayWindowEnabled: false }, INSIDE)).toBeNull();
    expect(openWindowOrigin({ ...day, dayWindowEnabled: false }, EARLY_OPEN)).toBe("anticipada");
  });
  it("prefers anticipada when both windows are open at once", () => {
    expect(openWindowOrigin({ ...day, earlyOpensAt: new Date("2026-11-27T11:00:00Z"), earlyClosesAt: new Date("2026-11-27T16:00:00Z") }, INSIDE)).toBe("anticipada");
  });
});

describe("jornadaStatus", () => {
  it("is open when either window is open", () => {
    expect(jornadaStatus(day, EARLY_OPEN)).toBe("open");
    expect(jornadaStatus(day, INSIDE)).toBe("open");
  });
  it("is pending while a window is still to open", () => {
    expect(jornadaStatus(day, EARLY_BEFORE)).toBe("pending");
    expect(jornadaStatus(day, BETWEEN)).toBe("pending");
  });
  it("is closed once every enabled window has closed", () => expect(jornadaStatus(day, AT_CLOSE)).toBe("closed"));
  it("does not wait for a disabled same-day window", () => expect(jornadaStatus({ ...day, dayWindowEnabled: false }, BETWEEN)).toBe("closed"));
});

describe("window checks with two windows", () => {
  it("lets an enturner create in the early window and in the same-day one, not in between", () => {
    expect(canCreateTurn(enturner, day, EARLY_OPEN)).toBe(true);
    expect(canCreateTurn(enturner, day, INSIDE)).toBe(true);
    expect(canCreateTurn(enturner, day, BETWEEN)).toBe(false);
  });
  it("refuses the same-day window of an enturner when it is disabled", () => {
    expect(canCreateTurn(enturner, { ...day, dayWindowEnabled: false }, INSIDE)).toBe(false);
  });
  it("lets an enturner edit and cancel her own pending turn while ANY window is open", () => {
    const own = { createdBy: "e1", status: "pendiente" as const };
    for (const can of [canEditTurn, canCancelTurn]) {
      expect(can(enturner, own, day, EARLY_OPEN)).toBe(true);
      expect(can(enturner, own, day, INSIDE)).toBe(true);
      expect(can(enturner, own, day, BETWEEN)).toBe(false);
      expect(can(enturner, own, { ...day, dayWindowEnabled: false }, INSIDE)).toBe(false);
    }
  });
});

describe("creationOrigin", () => {
  it("is the open window for an enturner", () => {
    expect(creationOrigin(enturner, day, "2026-11-27", EARLY_OPEN)).toBe("anticipada");
    expect(creationOrigin(enturner, day, "2026-11-27", INSIDE)).toBe("del_dia");
  });
  it("is null for an enturner with no open window", () => expect(creationOrigin(enturner, day, "2026-11-27", BETWEEN)).toBeNull());
  it("is anticipada for an admin before the date of the jornada in Bogotá, del_dia from it", () => {
    expect(creationOrigin(admin, day, "2026-11-27", BETWEEN)).toBe("anticipada");
    expect(creationOrigin(admin, day, "2026-11-27", new Date("2026-11-27T05:00:00Z"))).toBe("del_dia");
    expect(creationOrigin(admin, day, "2026-11-27", new Date("2026-11-27T04:59:00Z"))).toBe("anticipada");
    expect(creationOrigin(admin, day, "2026-11-27", AT_CLOSE)).toBe("del_dia");
  });
});

describe("closeEarlyWindowNow", () => {
  it("closes the early window when it is open", () => {
    expect(closeEarlyWindowNow(day, EARLY_OPEN)).toEqual({ ...day, earlyClosesAt: EARLY_OPEN });
  });
  it("is null when the early window is not open (the same-day one is not its business)", () => {
    expect(closeEarlyWindowNow(day, INSIDE)).toBeNull();
    expect(closeEarlyWindowNow(day, BETWEEN)).toBeNull();
  });
});

describe("closeDayWindowNow", () => {
  it("closes the same-day window when it is open", () => {
    expect(closeDayWindowNow(day, INSIDE)).toEqual({ ...day, closesAt: INSIDE });
  });
  it("is null when it is not open, or switched off", () => {
    expect(closeDayWindowNow(day, BETWEEN)).toBeNull();
    expect(closeDayWindowNow({ ...day, dayWindowEnabled: false }, INSIDE)).toBeNull();
  });
});

// Friday 2026-11-27 10:00 Bogotá: the next working day is Saturday 11-28, so Monday 11-30 on is freely booked.
describe("free-booking dates (after the next working day)", () => {
  const NOW = new Date("2026-11-27T15:00:00Z");
  const MONDAY = "2026-11-30";
  // The jornada of Monday: its early window is Saturday 07:00-17:00 and its own one Monday 06:00-18:00.
  const monday: DatedJornada = {
    date: MONDAY,
    opensAt: new Date("2026-11-30T11:00:00Z"),
    closesAt: new Date("2026-11-30T23:00:00Z"),
    dayWindowEnabled: true,
    earlyOpensAt: new Date("2026-11-28T12:00:00Z"),
    earlyClosesAt: new Date("2026-11-28T22:00:00Z"),
  };
  const own = { createdBy: "e1", status: "pendiente" as const };

  it("lets an enturner and an admin create at any hour, stored as anticipada", () => {
    expect(creationOrigin(enturner, monday, MONDAY, NOW)).toBe("anticipada");
    expect(creationOrigin(admin, monday, MONDAY, NOW)).toBe("anticipada");
    expect(creationOrigin(enturner, monday, MONDAY, new Date("2026-11-27T03:00:00Z"))).toBe("anticipada");
  });
  it("still refuses a user without a flag", () => expect(creationOrigin(nobody, monday, MONDAY, NOW)).toBeNull());
  it("keeps the window for the next working day and for today", () => {
    expect(creationOrigin(enturner, { ...day, dayWindowEnabled: false }, "2026-11-28", NOW)).toBeNull();
    expect(creationOrigin(enturner, day, "2026-11-27", AT_CLOSE)).toBeNull();
  });
  it("refuses a date beyond 30 days or a Sunday as free booking", () => {
    expect(creationOrigin(enturner, monday, "2027-01-15", NOW)).toBeNull();
    expect(creationOrigin(enturner, monday, "2026-11-29", NOW)).toBeNull();
  });
  it("lets an enturner edit and cancel her own pendiente request at any hour while the date is free", () => {
    for (const can of [canEditTurn, canCancelTurn]) {
      expect(can(enturner, own, monday, NOW)).toBe(true);
      expect(can(enturner, own, monday, new Date("2026-11-27T03:00:00Z"))).toBe(true);
      expect(can(enturner, { createdBy: "e2", status: "pendiente" }, monday, NOW)).toBe(false);
      expect(can(enturner, { createdBy: "e1", status: "asignado" }, monday, NOW)).toBe(false);
    }
  });
  it("applies the window again once the date becomes the next working day", () => {
    // Saturday 11-28 18:00 Bogotá: Monday is now the next working day and its early window (Saturday 07-17) is closed.
    const saturdayEvening = new Date("2026-11-28T23:00:00Z");
    for (const can of [canEditTurn, canCancelTurn]) {
      expect(can(enturner, own, monday, saturdayEvening)).toBe(false);
      expect(can(enturner, own, monday, new Date("2026-11-28T15:00:00Z"))).toBe(true); // window open
    }
  });
  it("leaves the admin rules unchanged", () => {
    expect(canCancelTurn(admin, { createdBy: "e1", status: "en_camino" }, monday, NOW)).toBe(false);
    expect(canEditTurn(admin, { createdBy: "e1", status: "en_camino" }, monday, NOW)).toBe(true);
  });
});
