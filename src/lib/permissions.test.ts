import { describe, expect, it } from "vitest";
import {
  canAssignDrivers,
  canChangeVehicleStatus,
  canDeleteVehicles,
  canDeliverOrders,
  canEditVehicleCapacity,
  canRenewVehicleDocuments,
  canEditVehicles,
  canManageVehicleFiles,
  canTransferVehicles,
  canManageDrivers,
  canManageSection,
  canSetKgPerBag,
  canAdminTurns,
  canEnturn,
  requiresClientLocation,
  requiresCompanyPoint,
  canManageCompanyPoints,
  canUseCoteroPayments,
  canUseDailyCash,
  canUseHumanResources,
  dailyCashAccess,
  canEditBox,
  canReopenBox,
  canUseTurns,
  canSeeClientAlerts,
  canUsePettyCash,
  canViewSection,
  ForbiddenError,
  homePath,
  isCommercialRole,
  loadScheduleAccess,
  parseRole,
  sectionOfPath,
  type Role,
  type Section,
} from "./permissions";

describe("parseRole", () => {
  it("keeps the known roles", () => {
    expect(parseRole("admin")).toBe("admin");
    expect(parseRole("staff")).toBe("staff");
    expect(parseRole("assistant")).toBe("assistant");
    expect(parseRole("superadmin")).toBe("superadmin");
    expect(parseRole("dispatcher")).toBe("dispatcher");
    expect(parseRole("loader")).toBe("loader");
    expect(parseRole("hr")).toBe("hr");
    expect(parseRole("enturner")).toBe("enturner");
  });

  it("falls back to the least privileged role", () => {
    expect(parseRole(undefined)).toBe("staff");
    expect(parseRole(null)).toBe("staff");
    expect(parseRole("")).toBe("staff");
    expect(parseRole("root")).toBe("staff");
    expect(parseRole("ADMIN")).toBe("staff");
    expect(parseRole("Assistant")).toBe("staff");
    expect(parseRole("commercial")).toBe("staff");
  });
});

const SECTIONS: ReadonlyArray<Section> = [
  "today",
  "fleet",
  "drivers",
  "inspections",
  "logbook",
  "owners",
  "sales",
  "clients",
  "loads",
  "orders",
];

/** The agreed matrix: "manage" = every write, "read" = view only, "locked" = not even the page. */
const MATRIX: Record<Role, Record<Section, "manage" | "read" | "locked">> = {
  admin: {
    today: "read",
    fleet: "manage",
    drivers: "manage",
    inspections: "manage",
    logbook: "manage",
    owners: "manage",
    sales: "manage",
    clients: "locked",
    loads: "locked",
    orders: "locked",
  },
  staff: {
    today: "locked",
    fleet: "read",
    drivers: "manage",
    inspections: "read",
    logbook: "locked",
    owners: "read",
    sales: "locked",
    clients: "locked",
    loads: "locked",
    orders: "locked",
  },
  assistant: {
    today: "locked",
    fleet: "read",
    drivers: "manage",
    inspections: "read",
    logbook: "manage",
    owners: "locked",
    sales: "locked",
    clients: "locked",
    loads: "locked",
    orders: "locked",
  },
  superadmin: {
    today: "manage",
    fleet: "manage",
    drivers: "manage",
    inspections: "manage",
    logbook: "manage",
    owners: "manage",
    sales: "manage",
    clients: "manage",
    loads: "manage",
    orders: "manage",
  },
  dispatcher: {
    today: "locked",
    fleet: "locked",
    drivers: "locked",
    inspections: "locked",
    logbook: "locked",
    owners: "locked",
    sales: "locked",
    clients: "manage",
    loads: "read",
    orders: "manage",
  },
  loader: {
    today: "locked",
    fleet: "locked",
    drivers: "locked",
    inspections: "locked",
    logbook: "locked",
    owners: "locked",
    sales: "locked",
    clients: "manage",
    loads: "manage",
    orders: "read",
  },
  hr: {
    today: "locked",
    fleet: "locked",
    drivers: "locked",
    inspections: "locked",
    logbook: "locked",
    owners: "locked",
    sales: "locked",
    clients: "locked",
    loads: "locked",
    orders: "locked",
  },
  enturner: {
    today: "locked",
    fleet: "locked",
    drivers: "locked",
    inspections: "locked",
    logbook: "locked",
    owners: "locked",
    sales: "locked",
    clients: "locked",
    loads: "locked",
    orders: "locked",
  },
};

const ROLES = ["admin", "staff", "assistant", "superadmin", "dispatcher", "loader"] as const;

describe("access matrix", () => {
  for (const role of ROLES) {
    for (const section of SECTIONS) {
      const level = MATRIX[role][section];
      it(`${role} on ${section} is ${level}`, () => {
        expect(canViewSection(role, section)).toBe(level !== "locked");
        expect(canManageSection(role, section)).toBe(level === "manage");
      });
    }
  }

  it("never lets a role manage what it cannot view", () => {
    for (const role of ROLES) {
      for (const section of SECTIONS) {
        if (canManageSection(role, section)) expect(canViewSection(role, section)).toBe(true);
      }
    }
  });
});

describe("canAssignDrivers", () => {
  it("lets admins and staff change a vehicle's driver, even though staff only reads the fleet", () => {
    expect(canAssignDrivers("admin")).toBe(true);
    expect(canAssignDrivers("staff")).toBe(true);
    expect(canManageSection("staff", "fleet")).toBe(false);
  });

  it("lets the assistant change a vehicle's driver because it edits vehicles", () => {
    expect(canAssignDrivers("assistant")).toBe(true);
  });
});

describe("canEditVehicleCapacity", () => {
  it("lets staff edit a vehicle's capacity even though it only reads the fleet", () => {
    expect(canEditVehicleCapacity("staff")).toBe(true);
    expect(canEditVehicles("staff")).toBe(false);
  });

  it("lets everyone who edits vehicles edit the capacity too", () => {
    for (const role of ROLES) {
      if (canEditVehicles(role)) expect(canEditVehicleCapacity(role)).toBe(true);
    }
    expect(canEditVehicleCapacity("admin")).toBe(true);
    expect(canEditVehicleCapacity("assistant")).toBe(true);
    expect(canEditVehicleCapacity("superadmin")).toBe(true);
  });

  it.each<Role>(["dispatcher", "loader"])("denies %s", (role) => {
    expect(canEditVehicleCapacity(role)).toBe(false);
  });
});

describe("canChangeVehicleStatus", () => {
  it("lets staff change a vehicle's status even though it only reads the fleet", () => {
    expect(canChangeVehicleStatus("staff")).toBe(true);
    expect(canEditVehicles("staff")).toBe(false);
  });

  it("lets everyone who edits vehicles change it too", () => {
    for (const role of ROLES) {
      if (canEditVehicles(role)) expect(canChangeVehicleStatus(role)).toBe(true);
    }
  });

  it.each<Role>(["dispatcher", "loader", "hr", "enturner"])("denies %s", (role) => {
    expect(canChangeVehicleStatus(role)).toBe(false);
  });
});

describe("canRenewVehicleDocuments", () => {
  it("lets staff register documents and the vehicle tax even though it only reads the fleet", () => {
    expect(canRenewVehicleDocuments("staff")).toBe(true);
    expect(canEditVehicles("staff")).toBe(false);
  });

  it("lets everyone who edits vehicles register them too", () => {
    for (const role of ROLES) {
      if (canEditVehicles(role)) expect(canRenewVehicleDocuments(role)).toBe(true);
    }
  });

  it.each<Role>(["dispatcher", "loader", "hr", "enturner"])("denies %s", (role) => {
    expect(canRenewVehicleDocuments(role)).toBe(false);
  });
});

describe("homePath", () => {
  it("sends each role to its first visible section", () => {
    expect(homePath("admin")).toBe("/");
    expect(homePath("staff")).toBe("/flota");
    expect(homePath("assistant")).toBe("/flota");
    expect(homePath("superadmin")).toBe("/");
    expect(homePath("dispatcher")).toBe("/cargues");
    expect(homePath("loader")).toBe("/cargues");
  });

  it("lands the dispatcher on the enturnamientos when she can use them", () => {
    expect(homePath("dispatcher", undefined, true)).toBe("/enturnamientos");
    expect(homePath("dispatcher", true, true)).toBe("/enturnamientos");
  });

  it("falls back to the next allowed section for the dispatcher without turns access", () => {
    expect(homePath("dispatcher", undefined, false)).toBe("/cargues");
  });

  it("only moves the dispatcher to the enturnamientos: every other role keeps its home", () => {
    expect(homePath("admin", undefined, true)).toBe("/");
    expect(homePath("staff", undefined, true)).toBe("/flota");
    expect(homePath("loader", undefined, true)).toBe("/cargues");
    expect(homePath("hr", undefined, true)).toBe("/sin-acceso");
    expect(homePath("hr", true, true)).toBe("/recursos-humanos");
  });

  it("lands an hr user with the human-resources flag on the dashboard", () => {
    expect(homePath("hr", true)).toBe("/recursos-humanos");
  });

  it("does not move a role that has a section of its own to human resources", () => {
    expect(homePath("admin", true)).toBe("/");
    expect(homePath("staff", true)).toBe("/flota");
    expect(homePath("dispatcher", true)).toBe("/cargues");
  });

  it("sends a user with the flag but no section there, and ignores a flag that is not exactly true", () => {
    expect(homePath("hr", "true")).not.toBe("/recursos-humanos");
    expect(homePath("hr", undefined)).not.toBe("/recursos-humanos");
  });

  it("sends a user with nothing to open to the no-access page instead of a guarded section", () => {
    expect(homePath("hr")).toBe("/sin-acceso");
    expect(homePath("hr", false)).toBe("/sin-acceso");
  });
});

describe("vehicle capabilities", () => {
  it("lets only admins sell and transfer vehicles", () => {
    expect(canTransferVehicles("admin")).toBe(true);
    expect(canTransferVehicles("assistant")).toBe(false);
    expect(canTransferVehicles("staff")).toBe(false);
  });

  it("lets the superadmin do every fleet write", () => {
    expect(canTransferVehicles("superadmin")).toBe(true);
    expect(canEditVehicles("superadmin")).toBe(true);
    expect(canDeleteVehicles("superadmin")).toBe(true);
    expect(canManageVehicleFiles("superadmin")).toBe(true);
    expect(canAssignDrivers("superadmin")).toBe(true);
    expect(canManageDrivers("superadmin")).toBe(true);
  });

  it.each<Role>(["dispatcher", "loader"])("gives %s no fleet capability", (role) => {
    expect(canTransferVehicles(role)).toBe(false);
    expect(canEditVehicles(role)).toBe(false);
    expect(canDeleteVehicles(role)).toBe(false);
    expect(canManageVehicleFiles(role)).toBe(false);
    expect(canAssignDrivers(role)).toBe(false);
  });

  it("lets admins and assistants create and edit vehicles, but not staff", () => {
    expect(canEditVehicles("admin")).toBe(true);
    expect(canEditVehicles("assistant")).toBe(true);
    expect(canEditVehicles("staff")).toBe(false);
  });

  it("lets only admins delete vehicles", () => {
    expect(canDeleteVehicles("admin")).toBe(true);
    expect(canDeleteVehicles("assistant")).toBe(false);
    expect(canDeleteVehicles("staff")).toBe(false);
  });

  it("lets admins and assistants upload, replace and delete vehicle files", () => {
    expect(canManageVehicleFiles("admin")).toBe(true);
    expect(canManageVehicleFiles("assistant")).toBe(true);
    expect(canManageVehicleFiles("staff")).toBe(false);
  });
});

describe("sectionOfPath", () => {
  it("maps each page to its section", () => {
    expect(sectionOfPath("/")).toBe("today");
    expect(sectionOfPath("/flota")).toBe("fleet");
    expect(sectionOfPath("/flota/ABC123")).toBe("fleet");
    expect(sectionOfPath("/conductores")).toBe("drivers");
    expect(sectionOfPath("/bitacora")).toBe("logbook");
    expect(sectionOfPath("/preoperacionales")).toBe("inspections");
    expect(sectionOfPath("/preoperacionales/0b9d2c1e")).toBe("inspections");
    expect(sectionOfPath("/parte-diario")).toBe("inspections");
    expect(sectionOfPath("/propietarios")).toBe("owners");
    expect(sectionOfPath("/ventas")).toBe("sales");
    expect(sectionOfPath("/clientes")).toBe("clients");
    expect(sectionOfPath("/cargues")).toBe("loads");
    expect(sectionOfPath("/pedidos")).toBe("orders");
  });

  it("no longer knows the removed deliveries page", () => {
    expect(sectionOfPath("/entregas")).toBeNull();
  });

  it("does not match a path that merely starts with a section name", () => {
    expect(sectionOfPath("/flotante")).toBeNull();
    expect(sectionOfPath("/login")).toBeNull();
  });

  it("leaves the public inspection form outside every section", () => {
    expect(sectionOfPath("/preoperacional")).toBeNull();
  });
});

describe("ForbiddenError", () => {
  it("carries a user-facing message", () => {
    const error = new ForbiddenError();
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("No tienes permiso para realizar esta acción.");
  });
});

describe("canManageDrivers", () => {
  it("allows admins and staff to create, edit and delete drivers", () => {
    expect(canManageDrivers("admin")).toBe(true);
    expect(canManageDrivers("staff")).toBe(true);
  });

  it("follows the drivers row of the matrix", () => {
    for (const role of ROLES) {
      expect(canManageDrivers(role)).toBe(canManageSection(role, "drivers"));
    }
  });
});

describe("canUsePettyCash", () => {
  it("is only for users flagged for it, whatever their role", () => {
    expect(canUsePettyCash(true)).toBe(true);
    expect(canUsePettyCash(false)).toBe(false);
  });

  it("is closed for anything that is not exactly true", () => {
    expect(canUsePettyCash(undefined)).toBe(false);
    expect(canUsePettyCash(null)).toBe(false);
    expect(canUsePettyCash("true")).toBe(false);
    expect(canUsePettyCash(1)).toBe(false);
  });
});

describe("canUseDailyCash", () => {
  it("is only for users flagged for it", () => {
    expect(canUseDailyCash(true)).toBe(true);
    expect(canUseDailyCash(false)).toBe(false);
  });

  it("is closed for anything that is not exactly true", () => {
    expect(canUseDailyCash(undefined)).toBe(false);
    expect(canUseDailyCash(null)).toBe(false);
    expect(canUseDailyCash("true")).toBe(false);
    expect(canUseDailyCash(1)).toBe(false);
  });
});

describe("enturner role", () => {
  it("has no access to any role section", () => {
    for (const section of SECTIONS) {
      expect(canViewSection("enturner", section)).toBe(false);
      expect(canManageSection("enturner", section)).toBe(false);
    }
  });

  it("lands on the enturnamientos, and on the no-access page without the turns flag", () => {
    expect(homePath("enturner", undefined, true)).toBe("/enturnamientos");
    expect(homePath("enturner", undefined, false)).toBe("/sin-acceso");
    expect(homePath("enturner")).toBe("/sin-acceso");
  });

  it("is not a commercial role", () => {
    expect(isCommercialRole("enturner")).toBe(false);
  });
});

describe("hr role", () => {
  it("has no access to any transport section", () => {
    for (const section of SECTIONS) {
      expect(canViewSection("hr", section)).toBe(false);
      expect(canManageSection("hr", section)).toBe(false);
    }
  });

  it("uses human resources only with the flag", () => {
    expect(canUseHumanResources(true)).toBe(true);
    expect(canUseHumanResources(false)).toBe(false);
  });

  it("is not a commercial role", () => {
    expect(isCommercialRole("hr")).toBe(false);
  });
});

describe("canUseHumanResources", () => {
  it("is only for users flagged for it", () => {
    expect(canUseHumanResources(true)).toBe(true);
    expect(canUseHumanResources(false)).toBe(false);
  });

  it("is closed for anything that is not exactly true", () => {
    expect(canUseHumanResources(undefined)).toBe(false);
    expect(canUseHumanResources(null)).toBe(false);
    expect(canUseHumanResources("true")).toBe(false);
    expect(canUseHumanResources(1)).toBe(false);
  });
});

describe("dailyCashAccess", () => {
  it("makes the flagged owner the owner of her own chain", () => {
    expect(dailyCashAccess({ id: "u1", hasDailyCash: true, dailyCashMemberOf: null })).toEqual({ ownerId: "u1", isOwner: true });
  });

  it("makes a member part of the named owner's chain, not the owner", () => {
    expect(dailyCashAccess({ id: "u2", hasDailyCash: false, dailyCashMemberOf: "u1" })).toEqual({ ownerId: "u1", isOwner: false });
  });

  it("prefers owning over being a member", () => {
    expect(dailyCashAccess({ id: "u2", hasDailyCash: true, dailyCashMemberOf: "u1" })).toEqual({ ownerId: "u2", isOwner: true });
  });

  it("is closed without the flag and without a valid owner", () => {
    expect(dailyCashAccess({ id: "u2", hasDailyCash: false, dailyCashMemberOf: null })).toBeNull();
    expect(dailyCashAccess({ id: "u2", hasDailyCash: false, dailyCashMemberOf: undefined })).toBeNull();
    expect(dailyCashAccess({ id: "u2", hasDailyCash: false, dailyCashMemberOf: "" })).toBeNull();
    expect(dailyCashAccess({ id: "u2", hasDailyCash: "true", dailyCashMemberOf: 5 })).toBeNull();
  });
});

describe("canEditBox", () => {
  const owner = { ownerId: "u1", isOwner: true };
  const member = { ownerId: "u1", isOwner: false };

  it("lets the owner edit every box of her chain", () => {
    expect(canEditBox(owner, "u1", "u1")).toBe(true);
    expect(canEditBox(owner, "u1", "u2")).toBe(true);
    expect(canEditBox(owner, "u1", null)).toBe(true);
  });

  it("lets a member edit only the boxes she created", () => {
    expect(canEditBox(member, "u2", "u2")).toBe(true);
    expect(canEditBox(member, "u2", "u1")).toBe(false);
    expect(canEditBox(member, "u2", null)).toBe(false);
  });
});

describe("canReopenBox", () => {
  it("is for the owner only", () => {
    expect(canReopenBox({ ownerId: "u1", isOwner: true })).toBe(true);
    expect(canReopenBox({ ownerId: "u1", isOwner: false })).toBe(false);
  });
});

describe("canUseCoteroPayments", () => {
  it("is only for users flagged for it", () => {
    expect(canUseCoteroPayments(true)).toBe(true);
    expect(canUseCoteroPayments(false)).toBe(false);
  });

  it("is closed for anything that is not exactly true", () => {
    expect(canUseCoteroPayments(undefined)).toBe(false);
    expect(canUseCoteroPayments(null)).toBe(false);
    expect(canUseCoteroPayments("true")).toBe(false);
    expect(canUseCoteroPayments(1)).toBe(false);
  });
});

describe("enturnamientos flags", () => {
  it("are each open only for exactly true", () => {
    for (const fn of [canAdminTurns, canEnturn]) {
      expect(fn(true)).toBe(true);
      for (const closed of [false, undefined, null, "true", 1]) expect(fn(closed)).toBe(false);
    }
  });

  it("requiresClientLocation is open only for exactly true", () => {
    expect(requiresClientLocation(true)).toBe(true);
    for (const closed of [false, undefined, null, "true", 1]) expect(requiresClientLocation(closed)).toBe(false);
  });

  it("requiresCompanyPoint is open only for exactly true", () => {
    expect(requiresCompanyPoint(true)).toBe(true);
    for (const closed of [false, undefined, null, "true", 1]) expect(requiresCompanyPoint(closed)).toBe(false);
  });

  it("manages the company points when administering the turns or requiring a point", () => {
    expect(canManageCompanyPoints(true, false)).toBe(true);
    expect(canManageCompanyPoints(false, true)).toBe(true);
    expect(canManageCompanyPoints(false, false)).toBe(false);
    expect(canManageCompanyPoints(undefined, "true")).toBe(false);
  });

  it("show the page to whoever has either flag", () => {
    expect(canUseTurns(true, false)).toBe(true);
    expect(canUseTurns(false, true)).toBe(true);
    expect(canUseTurns(false, false)).toBe(false);
    expect(canUseTurns(undefined, null)).toBe(false);
  });
});

describe("canSeeClientAlerts", () => {
  it("is the dispatcher's alone", () => {
    expect(canSeeClientAlerts("dispatcher")).toBe(true);
    for (const role of ["admin", "staff", "assistant", "superadmin", "loader", "hr", "enturner"] as const) {
      expect(canSeeClientAlerts(role)).toBe(false);
    }
  });
});

describe("loadScheduleAccess", () => {
  const roles = ["admin", "staff", "assistant", "superadmin", "dispatcher", "loader", "hr", "enturner"] as const;

  it("gives the admin access to whoever administers the turns, whatever the role", () => {
    for (const role of roles) expect(loadScheduleAccess(role, true, false)).toBe("admin");
  });

  it("lets only the loader who may enturn propose", () => {
    for (const role of roles) expect(loadScheduleAccess(role, false, true)).toBe(role === "loader" ? "proposer" : null);
  });

  it("is closed for anything but true flags", () => {
    expect(loadScheduleAccess("loader", false, false)).toBeNull();
    expect(loadScheduleAccess("loader", "true", 1)).toBeNull();
  });
});

describe("commercial sections", () => {
  it("lets the dispatcher manage clients and orders but only read loads", () => {
    expect(canManageSection("dispatcher", "clients")).toBe(true);
    expect(canManageSection("dispatcher", "orders")).toBe(true);
    expect(canViewSection("dispatcher", "loads")).toBe(true);
    expect(canManageSection("dispatcher", "loads")).toBe(false);
  });

  it("lets the loader manage clients and loads, only read orders", () => {
    expect(canManageSection("loader", "clients")).toBe(true);
    expect(canManageSection("loader", "loads")).toBe(true);
    expect(canViewSection("loader", "orders")).toBe(true);
    expect(canManageSection("loader", "orders")).toBe(false);
  });

  it("lets only the roles that manage orders change the kilograms per bag", () => {
    expect(canSetKgPerBag("dispatcher")).toBe(true);
    expect(canSetKgPerBag("superadmin")).toBe(true);
    for (const role of ["admin", "staff", "assistant", "loader"] as const) {
      expect(canSetKgPerBag(role)).toBe(false);
    }
  });

  it("lets the superadmin, the dispatcher and the loader deliver orders, and nobody else", () => {
    for (const role of ["superadmin", "dispatcher", "loader"] as const) expect(canDeliverOrders(role)).toBe(true);
    for (const role of ["admin", "staff", "assistant"] as const) expect(canDeliverOrders(role)).toBe(false);
  });

  it("does not let the loader edit orders just because it may deliver them", () => {
    expect(canDeliverOrders("loader")).toBe(true);
    expect(canManageSection("loader", "orders")).toBe(false);
  });

  it("keeps the whole area closed to the fleet roles and open to the superadmin", () => {
    for (const section of ["clients", "loads", "orders"] as const) {
      expect(canManageSection("superadmin", section)).toBe(true);
      for (const role of ["admin", "staff", "assistant"] as const) {
        expect(canViewSection(role, section)).toBe(false);
      }
    }
  });
});

describe("isCommercialRole", () => {
  it("is true only for the dispatcher and the loader", () => {
    expect(isCommercialRole("dispatcher")).toBe(true);
    expect(isCommercialRole("loader")).toBe(true);
    for (const role of ["admin", "staff", "assistant", "superadmin"] as const) {
      expect(isCommercialRole(role)).toBe(false);
    }
  });
});
