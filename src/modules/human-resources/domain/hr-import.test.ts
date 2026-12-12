import { describe, expect, it } from "vitest";
import { mapCompanyRow, mapEmployeeRow, mapImportBatchRow, mapTerminationRow } from "./hr-import";

describe("mapCompanyRow", () => {
  it("maps a source company, keeping its id and parsing the timestamp", () => {
    const row = mapCompanyRow({
      id: "c1",
      name: "Plantuladora El Imperio",
      nit: "901661832-5",
      logo_path: "c1/1.png",
      logo_name: "Plantuladora.png",
      created_at: "2026-08-22T03:53:13.040579+00:00",
    });
    expect(row).toEqual({
      id: "c1",
      name: "Plantuladora El Imperio",
      nit: "901661832-5",
      logoPath: "c1/1.png",
      logoName: "Plantuladora.png",
      createdAt: new Date("2026-08-22T03:53:13.040Z"),
    });
  });

  it("turns missing optional values into null", () => {
    const row = mapCompanyRow({ id: "c2", name: "X", created_at: "2026-08-22T03:53:13+00:00" });
    expect(row.nit).toBeNull();
    expect(row.logoPath).toBeNull();
    expect(row.logoName).toBeNull();
  });

  it("rejects a company without id or name", () => {
    expect(() => mapCompanyRow({ name: "X", created_at: "2026-08-22T03:53:13+00:00" })).toThrow(/id/);
    expect(() => mapCompanyRow({ id: "c", created_at: "2026-08-22T03:53:13+00:00" })).toThrow(/name/);
  });
});

const baseEmployee = {
  id: "e1",
  cedula: "1053344163",
  full_name: "VELASQUEZ SILVA ANA PAOLA",
  created_at: "2026-08-22T04:24:17.390463+00:00",
  updated_at: "2026-09-01T19:45:17.075754+00:00",
};

describe("mapEmployeeRow", () => {
  it("maps snake_case columns to the table's fields", () => {
    const row = mapEmployeeRow({
      ...baseEmployee,
      company_id: "c1",
      first_name: "VELASQUEZ SILVA",
      last_name: "ANA PAOLA",
      id_type: "ppt",
      id_issue_place: "BOGOTA",
      work_location: "CHIQUINQUIRA",
      work_schedule: "6:00am - 4:00pm",
      folder_number: "103",
      contract_type: "indefinido",
      contract_note: "nota",
      hire_date: "2018-01-26",
      exit_date: "2026-03-10",
      status: "retirado",
      has_medical_exam: true,
      medical_exam_date: "2026-01-02",
      contact1_name: "A",
      contact1_phone: "1",
      contact1_relationship: "madre",
      bank_account_number: "123",
      compensation_fund: "Comfaboy",
    });
    expect(row).toMatchObject({
      id: "e1",
      cedula: "1053344163",
      fullName: "VELASQUEZ SILVA ANA PAOLA",
      companyId: "c1",
      firstName: "VELASQUEZ SILVA",
      lastName: "ANA PAOLA",
      idType: "ppt",
      idIssuePlace: "BOGOTA",
      workLocation: "CHIQUINQUIRA",
      workSchedule: "6:00am - 4:00pm",
      folderNumber: "103",
      contractType: "indefinido",
      contractNote: "nota",
      hireDate: "2018-01-26",
      exitDate: "2026-03-10",
      status: "retirado",
      hasMedicalExam: true,
      medicalExamDate: "2026-01-02",
      contact1Name: "A",
      contact1Phone: "1",
      contact1Relationship: "madre",
      bankAccountNumber: "123",
      compensationFund: "Comfaboy",
    });
    expect(row.createdAt).toEqual(new Date("2026-08-22T04:24:17.390Z"));
    expect(row.updatedAt).toEqual(new Date("2026-09-01T19:45:17.075Z"));
  });

  it("uses the source defaults when a column is absent", () => {
    const row = mapEmployeeRow(baseEmployee);
    expect(row.idType).toBe("cc");
    expect(row.contractType).toBe("fijo");
    expect(row.status).toBe("activo");
    expect(row.hasMedicalExam).toBe(false);
  });

  it("turns null and absent optional values into null", () => {
    const row = mapEmployeeRow({ ...baseEmployee, company_id: null, hire_date: null, email: null });
    expect(row.companyId).toBeNull();
    expect(row.hireDate).toBeNull();
    expect(row.email).toBeNull();
    expect(row.exitDate).toBeNull();
    expect(row.position).toBeNull();
  });

  it("keeps a null column null instead of applying the default", () => {
    expect(mapEmployeeRow({ ...baseEmployee, work_schedule: null }).workSchedule).toBeNull();
  });

  it("trims a timestamp-shaped date down to the calendar day", () => {
    expect(mapEmployeeRow({ ...baseEmployee, hire_date: "2018-01-26T00:00:00+00:00" }).hireDate).toBe("2018-01-26");
  });

  it("rejects an unreadable date rather than guessing", () => {
    expect(() => mapEmployeeRow({ ...baseEmployee, hire_date: "26/01/2018" })).toThrow(/hire_date/);
  });

  it("rejects an employee without id, cedula or full name", () => {
    expect(() => mapEmployeeRow({ ...baseEmployee, id: undefined })).toThrow(/id/);
    expect(() => mapEmployeeRow({ ...baseEmployee, cedula: undefined })).toThrow(/cedula/);
    expect(() => mapEmployeeRow({ ...baseEmployee, full_name: undefined })).toThrow(/full_name/);
  });

  it("rejects an unreadable timestamp", () => {
    expect(() => mapEmployeeRow({ ...baseEmployee, created_at: "nope" })).toThrow(/created_at/);
  });
});

describe("mapTerminationRow", () => {
  const source = {
    id: "t1",
    employee_id: "e1",
    type: "renuncia",
    exit_date: "2026-08-24",
    reason: "presenta carta de renuncia",
    settlement_paid: true,
    notes: null,
    created_at: "2026-08-24T21:20:37.860157+00:00",
    updated_at: "2026-08-25T10:00:00.5+00:00",
  };

  it("maps a source termination, keeping its ids", () => {
    expect(mapTerminationRow(source)).toEqual({
      id: "t1",
      employeeId: "e1",
      type: "renuncia",
      exitDate: "2026-08-24",
      reason: "presenta carta de renuncia",
      settlementPaid: true,
      notes: null,
      createdAt: new Date("2026-08-24T21:20:37.860Z"),
      updatedAt: new Date("2026-08-25T10:00:00.500Z"),
    });
  });

  it("uses the source defaults when type or settlement are absent", () => {
    const row = mapTerminationRow({ ...source, type: undefined, settlement_paid: undefined });
    expect(row.type).toBe("vencimiento");
    expect(row.settlementPaid).toBe(false);
  });

  it("rejects a termination without id, employee or exit date", () => {
    expect(() => mapTerminationRow({ ...source, id: undefined })).toThrow(/id/);
    expect(() => mapTerminationRow({ ...source, employee_id: undefined })).toThrow(/employee_id/);
    expect(() => mapTerminationRow({ ...source, exit_date: null })).toThrow(/exit_date/);
  });
});

describe("mapImportBatchRow", () => {
  const source = {
    id: "b1",
    file_name: "empleados.xlsx",
    total_rows: 120,
    created_count: 100,
    updated_count: 15,
    error_count: 5,
    errors: [{ sheet: "A", rowNumber: 7, message: "Fecha inválida" }],
    created_by: "6f1c0d0e-0000-0000-0000-000000000000",
    created_at: "2026-08-24T22:02:26.451306+00:00",
  };

  it("maps a source batch and drops the legacy author", () => {
    const row = mapImportBatchRow(source);
    expect(row).toEqual({
      id: "b1",
      fileName: "empleados.xlsx",
      totalRows: 120,
      createdCount: 100,
      updatedCount: 15,
      errorCount: 5,
      errors: [{ sheet: "A", rowNumber: 7, message: "Fecha inválida" }],
      createdBy: null,
      createdAt: new Date("2026-08-24T22:02:26.451Z"),
    });
  });

  it("defaults absent counts to zero and absent errors to an empty list", () => {
    const row = mapImportBatchRow({ id: "b2", file_name: "x.xlsx", created_at: source.created_at });
    expect([row.totalRows, row.createdCount, row.updatedCount, row.errorCount]).toEqual([0, 0, 0, 0]);
    expect(row.errors).toEqual([]);
  });

  it("rejects counts that are not integers and errors that are not a list", () => {
    expect(() => mapImportBatchRow({ ...source, total_rows: "12" })).toThrow(/total_rows/);
    expect(() => mapImportBatchRow({ ...source, errors: "boom" })).toThrow(/errors/);
  });
});
