import { describe, expect, it } from "vitest";
import { HumanResourcesError, type EmployeeValues, type TerminationValues } from "../domain/employee";
import { parseEmployeeSheets, type Cell, type ParseResult } from "../domain/employee-import";
import { createHumanResourcesCommands, type HumanResourcesPorts, type ImportPlan } from "./hr-commands";

const actor = { userId: "user-1" };

const employee = (patch: Partial<EmployeeValues> = {}): EmployeeValues => ({
  cedula: "1053344163",
  idType: "cc",
  gender: null,
  idIssuePlace: null,
  firstName: "Ana",
  lastName: "Gómez",
  fullName: "Ana Gómez",
  email: null,
  phone: "3144051618",
  landline: null,
  address: null,
  folderNumber: null,
  contact1Name: null,
  contact1Relationship: null,
  contact1Phone: null,
  contact2Name: null,
  contact2Relationship: null,
  contact2Phone: null,
  bankName: null,
  bankAccountType: null,
  bankAccountNumber: null,
  eps: null,
  pensionFund: null,
  severanceFund: null,
  arl: null,
  compensationFund: null,
  hasMedicalExam: false,
  medicalExamDate: null,
  companyId: "c1",
  position: "Operaria",
  workLocation: null,
  municipality: null,
  workSchedule: null,
  hireDate: "2026-01-01",
  contractStartDate: null,
  contractType: "indefinido",
  contractEndDate: null,
  contractNote: null,
  exitDate: null,
  status: "activo",
  notes: null,
  ...patch,
});

const termination: TerminationValues = { type: "renuncia", exitDate: "2026-12-10", reason: null, settlementPaid: false, notes: null };

function fakePorts(overrides: Partial<HumanResourcesPorts> = {}) {
  const calls = { inserted: [] as EmployeeValues[], updated: [] as Array<[string, EmployeeValues]>, terminated: [] as Array<[string, TerminationValues]>, plans: [] as ImportPlan[] };
  const ports: HumanResourcesPorts = {
    listCompanies: async () => [
      { id: "c1", name: "Transportes El Imperio" },
      { id: "c2", name: "Fabián Páez" },
    ],
    findEmployeeIdByCedula: async () => null,
    insertEmployee: async (values) => {
      calls.inserted.push(values);
      return { id: "new-id" };
    },
    updateEmployee: async (id, values) => {
      calls.updated.push([id, values]);
      return true;
    },
    findEmployeeForTermination: async () => ({ status: "activo", hireDate: "2026-01-01" }),
    registerTermination: async (id, values) => {
      calls.terminated.push([id, values]);
    },
    findExistingCedulas: async () => new Set<string>(),
    applyImport: async (plan) => {
      calls.plans.push(plan);
      return { created: plan.rows.length, updated: 0 };
    },
    ...overrides,
  };
  return { ports, calls };
}

describe("createEmployee", () => {
  it("stores a new employee and returns its id", async () => {
    const { ports, calls } = fakePorts();
    expect(await createHumanResourcesCommands(ports).createEmployee(employee())).toEqual({ id: "new-id" });
    expect(calls.inserted).toHaveLength(1);
  });

  it("refuses a cédula that already belongs to someone", async () => {
    const { ports, calls } = fakePorts({ findEmployeeIdByCedula: async () => "other" });
    await expect(createHumanResourcesCommands(ports).createEmployee(employee())).rejects.toThrow("Ya existe un empleado con ese número de documento.");
    expect(calls.inserted).toEqual([]);
  });
});

describe("updateEmployee", () => {
  it("updates the employee", async () => {
    const { ports, calls } = fakePorts();
    await createHumanResourcesCommands(ports).updateEmployee("e1", employee());
    expect(calls.updated.map(([id]) => id)).toEqual(["e1"]);
  });

  it("allows keeping its own cédula but not taking another employee's", async () => {
    const own = fakePorts({ findEmployeeIdByCedula: async () => "e1" });
    await expect(createHumanResourcesCommands(own.ports).updateEmployee("e1", employee())).resolves.toBeUndefined();
    const taken = fakePorts({ findEmployeeIdByCedula: async () => "e2" });
    await expect(createHumanResourcesCommands(taken.ports).updateEmployee("e1", employee())).rejects.toBeInstanceOf(HumanResourcesError);
    expect(taken.calls.updated).toEqual([]);
  });

  it("says so when the employee no longer exists", async () => {
    const { ports } = fakePorts({ updateEmployee: async () => false });
    await expect(createHumanResourcesCommands(ports).updateEmployee("e1", employee())).rejects.toThrow("El empleado ya no existe.");
  });
});

describe("registerTermination", () => {
  it("registers the retirement of an active employee", async () => {
    const { ports, calls } = fakePorts();
    await createHumanResourcesCommands(ports).registerTermination("e1", termination);
    expect(calls.terminated).toEqual([["e1", termination]]);
  });

  it("refuses an unknown or already retired employee", async () => {
    const gone = fakePorts({ findEmployeeForTermination: async () => null });
    await expect(createHumanResourcesCommands(gone.ports).registerTermination("e1", termination)).rejects.toThrow("El empleado ya no existe.");
    const retired = fakePorts({ findEmployeeForTermination: async () => ({ status: "retirado", hireDate: "2026-01-01" }) });
    await expect(createHumanResourcesCommands(retired.ports).registerTermination("e1", termination)).rejects.toThrow("El empleado ya está retirado.");
    expect(gone.calls.terminated.concat(retired.calls.terminated)).toEqual([]);
  });

  it("refuses an exit before the hire date", async () => {
    const { ports } = fakePorts();
    await expect(createHumanResourcesCommands(ports).registerTermination("e1", { ...termination, exitDate: "2025-12-31" })).rejects.toThrow(
      "La fecha de salida no puede ser anterior a la de ingreso.",
    );
  });
});

const sheet = (rows: Array<Record<string, Cell>>): ParseResult =>
  parseEmployeeSheets([
    {
      name: "FABIAN PAEZ",
      rows: [["Cédula", "Nombres", "Apellidos", "Cargo"], ...rows.map((r) => [r.c ?? null, r.n ?? null, r.a ?? null, r.p ?? null])],
    },
  ]);

describe("previewImport", () => {
  it("counts new and existing employees without writing", async () => {
    const { ports, calls } = fakePorts({ findExistingCedulas: async () => new Set(["222"]) });
    const parsed = sheet([
      { c: "111", n: "Ana", a: "Gómez" },
      { c: "222", n: "Luis", a: "Pérez" },
      { c: "111", n: "Ana", a: "Gómez" },
    ]);
    const preview = await createHumanResourcesCommands(ports).previewImport(parsed);
    expect(preview).toMatchObject({ totalRows: 3, creates: 1, updates: 1, sheets: ["FABIAN PAEZ"], issueCount: 1 });
    expect(calls.plans).toEqual([]);
  });

  it("carries no employee data, only counts and warnings", async () => {
    const { ports } = fakePorts();
    const preview = await createHumanResourcesCommands(ports).previewImport(sheet([{ c: "111", n: "Ana", a: "Gómez" }]));
    expect(JSON.stringify(preview)).not.toContain("Gómez");
    expect(JSON.stringify(preview)).not.toContain("111");
  });

  it("shows at most 50 warnings but counts all of them", async () => {
    const { ports } = fakePorts();
    const parsed = sheet(Array.from({ length: 60 }, (_, i) => ({ c: String(1000 + i) })));
    const preview = await createHumanResourcesCommands(ports).previewImport(parsed);
    expect(preview.issueCount).toBe(60);
    expect(preview.issues).toHaveLength(50);
  });
});

describe("confirmImport", () => {
  it("refuses a file without employees", async () => {
    const { ports } = fakePorts();
    await expect(createHumanResourcesCommands(ports).confirmImport(actor, "x.xlsx", sheet([]))).rejects.toThrow("No se encontraron filas con la columna Cédula.");
  });

  it("hands the whole import to one transaction, matching the company by sheet and recording the author", async () => {
    const { ports, calls } = fakePorts();
    const parsed = sheet([
      { c: "111", n: "Ana", a: "Gómez", p: "Operaria" },
      { c: "222", n: "Luis", a: "Pérez" },
    ]);
    const result = await createHumanResourcesCommands(ports).confirmImport(actor, "empleados.xlsx", parsed);
    expect(result).toEqual({ created: 2, updated: 0, errors: 0 });
    expect(calls.plans).toHaveLength(1);
    const [plan] = calls.plans;
    expect(plan.batch).toEqual({ fileName: "empleados.xlsx", totalRows: 2, errorCount: 0, issues: [], createdBy: "user-1" });
    expect(plan.rows.map((r) => r.insert.cedula)).toEqual(["111", "222"]);
    expect(plan.rows[0].insert).toMatchObject({ companyId: "c2", position: "Operaria" });
    expect(plan.rows[0].update).toMatchObject({ companyId: "c2", position: "Operaria" });
  });

  it("writes one row per cédula, the last one, and keeps the warnings in the batch", async () => {
    const { ports, calls } = fakePorts();
    const parsed = sheet([
      { c: "111", n: "Ana", a: "Gómez", p: "Primero" },
      { c: "111", n: "Ana", a: "Gómez", p: "Último" },
    ]);
    const result = await createHumanResourcesCommands(ports).confirmImport(actor, "x.xlsx", parsed);
    expect(result.errors).toBe(1);
    expect(calls.plans[0].rows).toHaveLength(1);
    expect(calls.plans[0].rows[0].insert.position).toBe("Último");
    expect(calls.plans[0].batch.totalRows).toBe(2);
    expect(calls.plans[0].batch.issues).toHaveLength(1);
    expect(calls.plans[0].batch.errorCount).toBe(1);
  });
});
