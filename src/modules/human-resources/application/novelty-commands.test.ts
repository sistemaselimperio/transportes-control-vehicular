import { describe, expect, it } from "vitest";
import { HumanResourcesError } from "../domain/employee";
import type { EmploymentSpan, EntitlementRecord, HolidayRecord, IncapacityRecord, LeaveRecord, LicenseRecord, VacationRecord } from "../domain/novelty";
import { createNoveltyCommands, type CertificateStorage, type NoveltyPorts } from "./novelty-commands";

const HOLIDAYS = new Set([
  "2025-01-01", "2025-01-06", "2025-03-24", "2025-04-17", "2025-04-18", "2025-05-01", "2025-06-02", "2025-06-23", "2025-06-30", "2025-07-20", "2025-08-07",
  "2025-08-18", "2025-10-13", "2025-11-03", "2025-11-17", "2025-12-08", "2025-12-25",
  "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15", "2026-06-29", "2026-07-20",
  "2026-08-07", "2026-08-17", "2026-10-12", "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
]);

const TODAY = "2026-12-12";
const EMPLOYEE = "11111111-1111-4111-8111-111111111111";
const veteran: EmploymentSpan = { hireDate: "2024-01-10", exitDate: null };
const PDF = Buffer.from("%PDF-1.7 fake");

interface World {
  employees: Map<string, EmploymentSpan>;
  incapacities: IncapacityRecord[];
  leaves: LeaveRecord[];
  licenses: LicenseRecord[];
  vacations: VacationRecord[];
  entitlements: EntitlementRecord[];
  payroll: Map<string, number>;
  holidays: HolidayRecord[];
  files: Map<string, Buffer>;
  removed: string[];
}

function setup(patch: Partial<World> = {}, options: { failInsertIncapacity?: boolean; feed?: (year: number) => Promise<unknown> } = {}) {
  const world: World = {
    employees: new Map([[EMPLOYEE, veteran]]),
    incapacities: [],
    leaves: [],
    licenses: [],
    vacations: [],
    entitlements: [],
    payroll: new Map(),
    holidays: [],
    files: new Map(),
    removed: [],
    ...patch,
  };
  let counter = 0;
  const nextId = () => `id-${++counter}`;

  const ports: NoveltyPorts = {
    findEmployeeSpan: async (id) => world.employees.get(id) ?? null,
    loadHolidayDates: async () => HOLIDAYS,

    findIncapacity: async (id) => world.incapacities.find((r) => r.id === id) ?? null,
    insertIncapacity: async (employeeId, v) => {
      if (options.failInsertIncapacity) throw new Error("db down");
      const record = { id: nextId(), employeeId, type: v.type, startDate: v.startDate, endDate: v.endDate, certificatePath: v.certificatePath, notes: v.notes };
      world.incapacities.push(record);
      return { id: record.id };
    },
    updateIncapacity: async (id, v) => {
      const i = world.incapacities.findIndex((r) => r.id === id);
      if (i < 0) return false;
      world.incapacities[i] = { ...world.incapacities[i], ...v };
      return true;
    },
    deleteIncapacity: async (id) => {
      const before = world.incapacities.length;
      world.incapacities = world.incapacities.filter((r) => r.id !== id);
      return world.incapacities.length < before;
    },

    listLeaves: async (employeeId) => world.leaves.filter((r) => r.employeeId === employeeId),
    findLeave: async (id) => world.leaves.find((r) => r.id === id) ?? null,
    insertLeave: async (employeeId, v) => {
      const record = { id: nextId(), employeeId, ...v };
      world.leaves.push(record);
      return { id: record.id };
    },
    updateLeave: async (id, v) => {
      const i = world.leaves.findIndex((r) => r.id === id);
      if (i < 0) return false;
      world.leaves[i] = { ...world.leaves[i], ...v };
      return true;
    },
    deleteLeave: async (id) => {
      const before = world.leaves.length;
      world.leaves = world.leaves.filter((r) => r.id !== id);
      return world.leaves.length < before;
    },

    findLicense: async (id) => world.licenses.find((r) => r.id === id) ?? null,
    insertLicense: async (employeeId, v) => {
      const record = { id: nextId(), employeeId, ...v };
      world.licenses.push(record);
      return { id: record.id };
    },
    updateLicense: async (id, v) => {
      const i = world.licenses.findIndex((r) => r.id === id);
      if (i < 0) return false;
      world.licenses[i] = { ...world.licenses[i], ...v };
      return true;
    },
    deleteLicense: async (id) => {
      const before = world.licenses.length;
      world.licenses = world.licenses.filter((r) => r.id !== id);
      return world.licenses.length < before;
    },

    listVacations: async (employeeId) => world.vacations.filter((r) => r.employeeId === employeeId),
    findVacation: async (id) => world.vacations.find((r) => r.id === id) ?? null,
    insertVacation: async (employeeId, v) => {
      const record = { id: nextId(), employeeId, ...v };
      world.vacations.push(record);
      return { id: record.id };
    },
    updateVacation: async (id, v) => {
      const i = world.vacations.findIndex((r) => r.id === id);
      if (i < 0) return false;
      world.vacations[i] = { ...world.vacations[i], ...v };
      return true;
    },
    deleteVacation: async (id) => {
      const before = world.vacations.length;
      world.vacations = world.vacations.filter((r) => r.id !== id);
      return world.vacations.length < before;
    },

    listEntitlements: async (employeeId) => world.entitlements.filter((r) => r.employeeId === employeeId),
    upsertEntitlement: async (employeeId, year, days) => {
      const i = world.entitlements.findIndex((r) => r.employeeId === employeeId && r.year === year);
      if (i >= 0) world.entitlements[i] = { ...world.entitlements[i], entitledDays: days };
      else world.entitlements.push({ id: nextId(), employeeId, year, entitledDays: days });
    },

    upsertPayrollBase: async (employeeId, periodKey, baseDays) => void world.payroll.set(`${employeeId}|${periodKey}`, baseDays),
    deletePayrollBase: async (employeeId, periodKey) => void world.payroll.delete(`${employeeId}|${periodKey}`),

    upsertHolidays: async (rows) => void world.holidays.push(...rows),
  };

  const storage: CertificateStorage = {
    put: async (path, data) => void world.files.set(path, data),
    remove: async (paths) => void world.removed.push(...paths),
  };

  const commands = createNoveltyCommands({ ports, storage, holidayFeed: options.feed ?? (async () => []), today: () => TODAY, now: () => new Date("2026-12-12T15:00:00Z") });
  return { world, commands };
}

const incapacity = { type: "general" as const, startDate: "2026-08-03", endDate: "2026-08-05", notes: null };
const leaveValues = { type: "sin_pago" as const, startDate: "2026-08-12", endDate: "2026-08-12", days: null, reason: "no llegó", notes: null };

describe("incapacities", () => {
  it("stores an incapacity of the employee", async () => {
    const { world, commands } = setup();
    await commands.createIncapacity(EMPLOYEE, incapacity, null);
    expect(world.incapacities).toHaveLength(1);
    expect(world.incapacities[0]).toMatchObject({ employeeId: EMPLOYEE, startDate: "2026-08-03", certificatePath: null });
  });

  it("refuses an employee that does not exist", async () => {
    const { commands } = setup({ employees: new Map() });
    await expect(commands.createIncapacity(EMPLOYEE, incapacity, null)).rejects.toThrow("El empleado ya no existe.");
  });

  it("refuses a range with no working day", async () => {
    const { world, commands } = setup();
    // 2 August 2026 is a Sunday.
    await expect(commands.createIncapacity(EMPLOYEE, { ...incapacity, startDate: "2026-08-02", endDate: "2026-08-02" }, null)).rejects.toThrow("Revisa las fechas de la incapacidad.");
    expect(world.incapacities).toHaveLength(0);
  });

  it("uploads the certificate under rrhh/certificados/<employee>/ and keeps its path", async () => {
    const { world, commands } = setup();
    await commands.createIncapacity(EMPLOYEE, incapacity, { name: "Cert ñandú (1).pdf", data: PDF });
    const path = world.incapacities[0].certificatePath;
    expect(path).toBe(`rrhh/certificados/${EMPLOYEE}/${new Date("2026-12-12T15:00:00Z").getTime()}_Cert_and_1_.pdf`);
    expect(world.files.get(path as string)).toEqual(PDF);
  });

  it("accepts an image and refuses any other kind of file or an empty or huge one", async () => {
    const { world, commands } = setup();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    await commands.createIncapacity(EMPLOYEE, incapacity, { name: "a.png", data: png });
    expect(world.incapacities).toHaveLength(1);
    await expect(commands.createIncapacity(EMPLOYEE, incapacity, { name: "a.exe", data: Buffer.from("MZ....") })).rejects.toThrow("El certificado debe ser un PDF o una imagen (JPG, PNG o WebP).");
    await expect(commands.createIncapacity(EMPLOYEE, incapacity, { name: "a.pdf", data: Buffer.alloc(0) })).rejects.toThrow("El certificado está vacío.");
    await expect(commands.createIncapacity(EMPLOYEE, incapacity, { name: "a.pdf", data: Buffer.concat([PDF, Buffer.alloc(4 * 1024 * 1024)]) })).rejects.toThrow("El certificado supera el límite de 4 MB.");
    expect(world.incapacities).toHaveLength(1);
  });

  it("removes the uploaded file when the row cannot be saved", async () => {
    const { world, commands } = setup({}, { failInsertIncapacity: true });
    await expect(commands.createIncapacity(EMPLOYEE, incapacity, { name: "a.pdf", data: PDF })).rejects.toThrow("db down");
    expect(world.removed).toHaveLength(1);
    expect(world.removed[0]).toMatch(/^rrhh\/certificados\//);
  });

  it("keeps the certificate on edit, replaces it with a new file, or removes it", async () => {
    const { world, commands } = setup();
    await commands.createIncapacity(EMPLOYEE, incapacity, { name: "a.pdf", data: PDF });
    const id = world.incapacities[0].id;
    const first = world.incapacities[0].certificatePath;

    await commands.updateIncapacity(id, { ...incapacity, notes: "editada" }, { file: null, removeCertificate: false });
    expect(world.incapacities[0]).toMatchObject({ certificatePath: first, notes: "editada" });
    expect(world.removed).toEqual([]);

    await commands.updateIncapacity(id, incapacity, { file: { name: "b.pdf", data: PDF }, removeCertificate: false });
    expect(world.incapacities[0].certificatePath).not.toBe(first);
    expect(world.removed).toEqual([first]);

    const second = world.incapacities[0].certificatePath as string;
    await commands.updateIncapacity(id, incapacity, { file: null, removeCertificate: true });
    expect(world.incapacities[0].certificatePath).toBeNull();
    expect(world.removed).toEqual([first, second]);
  });

  it("deletes the row and its certificate", async () => {
    const { world, commands } = setup();
    await commands.createIncapacity(EMPLOYEE, incapacity, { name: "a.pdf", data: PDF });
    const { id, certificatePath } = world.incapacities[0];
    await commands.deleteIncapacity(id);
    expect(world.incapacities).toHaveLength(0);
    expect(world.removed).toEqual([certificatePath]);
  });

  it("refuses to edit or delete one that is gone", async () => {
    const { commands } = setup();
    await expect(commands.updateIncapacity("nope", incapacity, { file: null, removeCertificate: false })).rejects.toThrow("La novedad ya no existe.");
    await expect(commands.deleteIncapacity("nope")).rejects.toThrow("La novedad ya no existe.");
  });
});

describe("leaves", () => {
  it("deducts the whole range when no days are given", async () => {
    const { world, commands } = setup();
    // Fri 14 and Sat 15 August: 2 working days.
    await commands.createLeave(EMPLOYEE, { ...leaveValues, startDate: "2026-08-14", endDate: "2026-08-15" });
    expect(world.leaves[0].days).toBe(2);
  });

  it("keeps the declared days, even half a day", async () => {
    const { world, commands } = setup();
    await commands.createLeave(EMPLOYEE, { ...leaveValues, days: 0.5 });
    expect(world.leaves[0].days).toBe(0.5);
  });

  it("refuses a range without working days", async () => {
    const { commands } = setup();
    await expect(commands.createLeave(EMPLOYEE, { ...leaveValues, startDate: "2026-08-16", endDate: "2026-08-16" })).rejects.toThrow("Revisa las fechas del permiso.");
  });

  describe("that discount vacation", () => {
    const discount = { ...leaveValues, type: "vacaciones" as const, startDate: "2026-08-12", endDate: "2026-08-14", days: null };
    // Stored past entitlements of 0 leave only the automatic 12 days of 2026.
    const entitlements: EntitlementRecord[] = [
      { id: "n1", employeeId: EMPLOYEE, year: 2024, entitledDays: 0 },
      { id: "n2", employeeId: EMPLOYEE, year: 2025, entitledDays: 0 },
    ];

    it("is stored when it fits and leaves the reserve", async () => {
      const { world, commands } = setup({ entitlements: [{ ...entitlements[0], entitledDays: 10 }, { ...entitlements[1], entitledDays: 10 }] });
      const result = await commands.createLeave(EMPLOYEE, discount);
      expect(result.warning).toBeNull();
      expect(world.leaves).toHaveLength(1);
    });

    it("is blocked above 7 days", async () => {
      const { world, commands } = setup({ entitlements });
      await expect(commands.createLeave(EMPLOYEE, { ...discount, days: 8 })).rejects.toThrow("Bloqueado: el máximo legal de permiso con descuento de vacaciones es 7 días.");
      expect(world.leaves).toHaveLength(0);
    });

    it("is blocked above the available balance", async () => {
      const { commands } = setup({ entitlements: [{ ...entitlements[0], entitledDays: 0 }, { ...entitlements[1], entitledDays: 0 }], employees: new Map([[EMPLOYEE, { hireDate: "2026-12-01", exitDate: null }]]) });
      // Hired 1 December: the accrual of 2026 is 1 day.
      await expect(commands.createLeave(EMPLOYEE, { ...discount, days: 3 })).rejects.toThrow(/^Bloqueado: solo hay 1 días disponibles y se intentan descontar 3\.$/);
    });

    it("is stored with a warning when fewer than 7 days would remain", async () => {
      const { world, commands } = setup({ entitlements });
      const result = await commands.createLeave(EMPLOYEE, { ...discount, days: 6 });
      expect(result.warning).toBe("Atención: quedarían 6 días, menos de los 7 días que deben reservarse. El empleado debería solicitar pago.");
      expect(world.leaves).toHaveLength(1);
    });

    it("does not count the leave being edited twice", async () => {
      const { world, commands } = setup({ entitlements });
      await commands.createLeave(EMPLOYEE, { ...discount, days: 6 });
      const id = world.leaves[0].id;
      // Available is 12 with the existing leave left out of the summary; editing to 6 again must still pass.
      const result = await commands.updateLeave(id, { ...discount, days: 6 });
      expect(result.warning).toContain("quedarían 6 días");
      expect(world.leaves).toHaveLength(1);
    });

    it("ignores registered vacation periods when checking the balance, as the legacy dialog did", async () => {
      const taken: VacationRecord = { id: "v", employeeId: EMPLOYEE, year: 2026, startDate: "2026-02-02", endDate: "2026-02-20", days: 12, destination: null, notes: null };
      const { world, commands } = setup({ entitlements, vacations: [taken] });
      await commands.createLeave(EMPLOYEE, { ...discount, days: 3 });
      expect(world.leaves).toHaveLength(1);
    });

    it("an unpaid leave is never checked against the balance", async () => {
      const { world, commands } = setup({ entitlements });
      await commands.createLeave(EMPLOYEE, { ...leaveValues, days: 9 });
      expect(world.leaves).toHaveLength(1);
    });
  });

  it("deletes a leave and refuses one that is gone", async () => {
    const { world, commands } = setup();
    await commands.createLeave(EMPLOYEE, leaveValues);
    await commands.deleteLeave(world.leaves[0].id);
    expect(world.leaves).toHaveLength(0);
    await expect(commands.deleteLeave("nope")).rejects.toThrow("La novedad ya no existe.");
  });
});

describe("licenses", () => {
  const license = { type: "luto" as const, startDate: "2026-08-10", endDate: "2026-08-14", reason: "fallecimiento", notes: null };

  it("stores the working days of the range", async () => {
    const { world, commands } = setup();
    await commands.createLicense(EMPLOYEE, license);
    // Mon 10 to Fri 14 August, the 7th is not inside: 5 days.
    expect(world.licenses[0]).toMatchObject({ days: 5, type: "luto", reason: "fallecimiento" });
  });

  it("recomputes the days on edit", async () => {
    const { world, commands } = setup();
    await commands.createLicense(EMPLOYEE, license);
    await commands.updateLicense(world.licenses[0].id, { ...license, endDate: "2026-08-12" });
    expect(world.licenses[0].days).toBe(3);
  });

  it("refuses a range without working days and a missing employee", async () => {
    const { commands } = setup();
    await expect(commands.createLicense(EMPLOYEE, { ...license, startDate: "2026-08-09", endDate: "2026-08-09" })).rejects.toThrow("Revisa las fechas de la licencia.");
    const { commands: lonely } = setup({ employees: new Map() });
    await expect(lonely.createLicense(EMPLOYEE, license)).rejects.toThrow("El empleado ya no existe.");
  });

  it("deletes", async () => {
    const { world, commands } = setup();
    await commands.createLicense(EMPLOYEE, license);
    await commands.deleteLicense(world.licenses[0].id);
    expect(world.licenses).toHaveLength(0);
  });
});

describe("vacations", () => {
  const period = { startDate: "2026-08-24", endDate: "2026-09-05", destination: "descanso", notes: null, confirmExcess: false };
  const stored: EntitlementRecord[] = [
    { id: "n1", employeeId: EMPLOYEE, year: 2024, entitledDays: 15 },
    { id: "n2", employeeId: EMPLOYEE, year: 2025, entitledDays: 15 },
  ];

  it("stores the period with its year and working days", async () => {
    const { world, commands } = setup({ entitlements: stored });
    await commands.createVacation(EMPLOYEE, period);
    // Aug 24 (Mon) .. Sep 5 (Sat): 13 days minus the Sundays on Aug 30.
    expect(world.vacations[0]).toMatchObject({ year: 2026, days: 12, destination: "descanso", startDate: "2026-08-24" });
  });

  it("uses the year of the start date", async () => {
    const { world, commands } = setup({ entitlements: stored });
    await commands.createVacation(EMPLOYEE, { ...period, startDate: "2026-12-28", endDate: "2027-01-05" });
    expect(world.vacations[0].year).toBe(2026);
  });

  it("refuses overlapping periods of the same employee, but not the one being edited", async () => {
    const { world, commands } = setup({ entitlements: stored });
    await commands.createVacation(EMPLOYEE, period);
    await expect(commands.createVacation(EMPLOYEE, { ...period, startDate: "2026-09-05", endDate: "2026-09-10" })).rejects.toThrow("Ya existe un período de vacaciones que se solapa con estas fechas.");
    await commands.updateVacation(world.vacations[0].id, { ...period, endDate: "2026-09-04" });
    expect(world.vacations[0].endDate).toBe("2026-09-04");
  });

  it("requires confirmation when the period exceeds the available balance", async () => {
    const { world, commands } = setup({ entitlements: [{ ...stored[0], entitledDays: 0 }, { ...stored[1], entitledDays: 0 }] });
    // Only the automatic 12 days of 2026 are available; the period has 25 working days.
    const long = { ...period, endDate: "2026-09-30" };
    await expect(commands.createVacation(EMPLOYEE, long)).rejects.toThrow(/Saldo insuficiente: .* solo hay 12 disponibles/);
    expect(world.vacations).toHaveLength(0);
    await commands.createVacation(EMPLOYEE, { ...long, confirmExcess: true });
    expect(world.vacations).toHaveLength(1);
  });

  it("discounts the other periods of the employee from the balance", async () => {
    const { commands } = setup({ entitlements: [{ ...stored[0], entitledDays: 0 }, { ...stored[1], entitledDays: 0 }] });
    await commands.createVacation(EMPLOYEE, { ...period, startDate: "2026-02-02", endDate: "2026-02-14" }); // 12 days: exactly the available balance
    await expect(commands.createVacation(EMPLOYEE, { ...period, startDate: "2026-03-02", endDate: "2026-03-04" })).rejects.toThrow(/Saldo insuficiente/);
  });

  it("refuses a range without working days", async () => {
    const { commands } = setup({ entitlements: stored });
    await expect(commands.createVacation(EMPLOYEE, { ...period, startDate: "2026-08-30", endDate: "2026-08-30" })).rejects.toThrow("Revisa las fechas del período.");
  });

  it("deletes", async () => {
    const { world, commands } = setup({ entitlements: stored });
    await commands.createVacation(EMPLOYEE, period);
    await commands.deleteVacation(world.vacations[0].id);
    expect(world.vacations).toHaveLength(0);
  });
});

describe("entitlements", () => {
  it("stores the entitlement of a past year", async () => {
    const { world, commands } = setup();
    await commands.setEntitlement(EMPLOYEE, { year: 2025, days: 13.5 });
    expect(world.entitlements).toMatchObject([{ employeeId: EMPLOYEE, year: 2025, entitledDays: 13.5 }]);
    await commands.setEntitlement(EMPLOYEE, { year: 2025, days: 14 });
    expect(world.entitlements).toHaveLength(1);
    expect(world.entitlements[0].entitledDays).toBe(14);
  });

  it("refuses to edit the automatic entitlement of the current year", async () => {
    const { commands } = setup();
    await expect(commands.setEntitlement(EMPLOYEE, { year: 2026, days: 10 })).rejects.toThrow("El derecho del año en curso es automático: usa «Recalcular derecho».");
  });

  it("recalculates and stores the current year (12 days for 280 working days)", async () => {
    const { world, commands } = setup();
    const entitled = await commands.recalcCurrentEntitlement(EMPLOYEE);
    expect(entitled).toBe(12);
    expect(world.entitlements).toMatchObject([{ year: 2026, entitledDays: 12 }]);
  });

  it("explains why it cannot recalculate", async () => {
    const { commands } = setup({ employees: new Map([[EMPLOYEE, { hireDate: null, exitDate: null }]]) });
    await expect(commands.recalcCurrentEntitlement(EMPLOYEE)).rejects.toThrow("El empleado no tiene fecha de ingreso registrada.");
  });

  it("refuses a missing employee", async () => {
    const { commands } = setup({ employees: new Map() });
    await expect(commands.setEntitlement(EMPLOYEE, { year: 2025, days: 1 })).rejects.toThrow("El empleado ya no existe.");
    await expect(commands.recalcCurrentEntitlement(EMPLOYEE)).rejects.toThrow("El empleado ya no existe.");
  });
});

describe("payroll base days", () => {
  it("stores an override and restores the automatic value when blank", async () => {
    const { world, commands } = setup();
    expect(await commands.setPayrollBase(EMPLOYEE, { periodKey: "2026-08-Q2", baseDays: 8 })).toBe("saved");
    expect(world.payroll.get(`${EMPLOYEE}|2026-08-Q2`)).toBe(8);
    expect(await commands.setPayrollBase(EMPLOYEE, { periodKey: "2026-08-Q2", baseDays: null })).toBe("restored");
    expect(world.payroll.size).toBe(0);
  });

  it("refuses a missing employee", async () => {
    const { commands } = setup({ employees: new Map() });
    await expect(commands.setPayrollBase(EMPLOYEE, { periodKey: "2026-08-Q2", baseDays: 8 })).rejects.toThrow("El empleado ya no existe.");
  });
});

describe("holiday sync", () => {
  const nager = [
    { date: "2027-01-01", localName: "Año Nuevo" },
    { date: "2027-01-11", localName: "Día de los Reyes Magos" },
  ];

  it("stores what the service returns", async () => {
    const { world, commands } = setup({}, { feed: async () => nager });
    expect(await commands.syncHolidays(2027)).toBe(2);
    expect(world.holidays.map((h) => h.date)).toEqual(["2027-01-01", "2027-01-11"]);
  });

  it("writes nothing when the service fails: no fallback dates", async () => {
    const { world, commands } = setup({}, {
      feed: async () => {
        throw new HumanResourcesError("No se pudo conectar con el servicio de festivos.");
      },
    });
    await expect(commands.syncHolidays(2027)).rejects.toThrow("No se pudo conectar con el servicio de festivos.");
    expect(world.holidays).toEqual([]);
  });

  it("writes nothing when the service answers with something unusable", async () => {
    const { world, commands } = setup({}, { feed: async () => ({ message: "rate limited" }) });
    await expect(commands.syncHolidays(2027)).rejects.toThrow(HumanResourcesError);
    expect(world.holidays).toEqual([]);
  });
});
