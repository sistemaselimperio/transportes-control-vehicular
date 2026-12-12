import { describe, expect, it } from "vitest";
import type { EmployeeRecord } from "./employee";
import { baseSheet, employeeFileName, employeeSheet, selectionSheet, type ExportRow } from "./employee-export";

const companies = [{ id: "c1", name: "Imperio" }];

const row = (patch: Partial<ExportRow> = {}): ExportRow => ({
  cedula: "123",
  fullName: "Ana Pérez",
  companyId: "c1",
  position: "Operaria",
  hireDate: "2025-03-01",
  contractType: "fijo",
  contractEndDate: "2026-09-01",
  exitDate: null,
  status: "activo",
  phone: "3001112233",
  workLocation: "Bodega",
  workSchedule: "L-S",
  ...patch,
});

describe("baseSheet", () => {
  it("writes the whole base of employees", () => {
    const [sheet] = baseSheet([row(), row({ cedula: "9", companyId: null, contractType: "indefinido", contractEndDate: null, exitDate: "2026-01-02", status: "retirado", phone: null, workLocation: null, workSchedule: null })], companies);
    expect(sheet.name).toBe("Empleados");
    const [block] = sheet.blocks;
    expect(block.title).toBe("BASE DE EMPLEADOS — GRUPO EL IMPERIO");
    expect(block.header).toEqual(["Cédula", "Nombre", "Empresa", "Cargo", "Ingreso", "Fin contrato", "Salida", "Celular", "Lugar de trabajo", "Horario", "Estado"]);
    expect(block.rows).toEqual([
      ["123", "Ana Pérez", "Imperio", "Operaria", "01/mar/2025", "01/sep/2026", "", "3001112233", "Bodega", "L-S", "Activo"],
      ["9", "Ana Pérez", "", "Operaria", "01/mar/2025", "Indefinido", "02/ene/2026", "", "", "", "Retirado"],
    ]);
  });
});

describe("selectionSheet", () => {
  it("writes the current selection with the contract type", () => {
    const [sheet] = selectionSheet([row(), row({ contractType: "indefinido", contractEndDate: null })], companies);
    expect(sheet.blocks[0].title).toBe("EMPLEADOS (SELECCIÓN ACTUAL)");
    expect(sheet.blocks[0].header).toEqual(["Cédula", "Nombre", "Empresa", "Cargo", "Ingreso", "Tipo de contrato", "Fin contrato", "Estado"]);
    expect(sheet.blocks[0].rows).toEqual([
      ["123", "Ana Pérez", "Imperio", "Operaria", "01/mar/2025", "Término fijo", "01/sep/2026", "Activo"],
      ["123", "Ana Pérez", "Imperio", "Operaria", "01/mar/2025", "Indefinido", "—", "Activo"],
    ]);
  });

  it("infers the contract type from the end date when the type is empty", () => {
    const [sheet] = selectionSheet([row({ contractType: "" })], companies);
    expect(sheet.blocks[0].rows[0][5]).toBe("Término fijo");
  });
});

const employee: EmployeeRecord = {
  id: "e1",
  cedula: "1053",
  idType: "cc",
  idIssuePlace: "Bogotá",
  firstName: "Ana",
  lastName: "Pérez",
  fullName: "Ana Pérez",
  email: null,
  phone: "300",
  landline: null,
  address: "Calle 1",
  folderNumber: null,
  contact1Name: "Luis",
  contact1Relationship: "Esposo",
  contact1Phone: "311",
  contact2Name: null,
  contact2Relationship: null,
  contact2Phone: null,
  bankName: "Bancolombia",
  bankAccountType: "ahorros",
  bankAccountNumber: "000111",
  eps: "Sura",
  pensionFund: "Porvenir",
  severanceFund: null,
  arl: "Positiva",
  compensationFund: "Compensar",
  hasMedicalExam: true,
  medicalExamDate: "2025-02-20",
  companyId: "c1",
  position: "Operaria",
  workLocation: null,
  municipality: null,
  workSchedule: null,
  hireDate: "2025-03-01",
  contractType: "fijo",
  contractEndDate: "2026-09-01",
  contractNote: null,
  exitDate: null,
  status: "activo",
  notes: null,
};

describe("employeeSheet", () => {
  const sheet = employeeSheet({
    employee,
    year: 2026,
    quincenas: [{ label: "Q1 Ene 2026", baseDays: 15, leaveDays: 1, incapacityDays: 0, vacationDays: 0, workedDays: 14 }],
    vacationRows: [{ year: 2025, entitled: 15, used: 5, balance: 10 }],
  });

  it("is one sheet with the personal sheet, the quincenas of the year and the vacations", () => {
    expect(sheet.name).toBe("Hoja de vida");
    expect(sheet.blocks.map((b) => b.title)).toEqual(["HOJA LABORAL — ANA PÉREZ", "QUINCENAS 2026", "VACACIONES"]);
  });

  it("writes the bank and affiliation data the legacy sheet had", () => {
    const rows = Object.fromEntries(sheet.blocks[0].rows.map((r) => [r[0], r[1]]));
    expect(rows["Tipo de documento"]).toBe("Cédula de ciudadanía");
    expect(rows["Contacto 1"]).toBe("Luis · Esposo · 311");
    expect(rows["Contacto 2"]).toBe("");
    expect(rows["Banco"]).toBe("Bancolombia");
    expect(rows["Tipo de cuenta"]).toBe("Ahorros");
    expect(rows["Cuenta de nómina"]).toBe("000111");
    expect(rows["Exámenes médicos"]).toBe("Sí");
    expect(rows["Fecha examen médico"]).toBe("20/feb/2025");
    expect(rows["Tipo de contrato"]).toBe("Término fijo");
    expect(rows["Fin contrato"]).toBe("01/sep/2026");
    expect(rows["Estado"]).toBe("Activo");
  });

  it("writes the quincena and vacation tables", () => {
    expect(sheet.blocks[1].header).toEqual(["Quincena", "Base", "Permisos", "Incapacidad", "Vacaciones", "Trabajados"]);
    expect(sheet.blocks[1].rows).toEqual([["Q1 Ene 2026", 15, 1, 0, 0, 14]]);
    expect(sheet.blocks[2].header).toEqual(["Año", "Derecho", "Tomados", "Saldo"]);
    expect(sheet.blocks[2].rows).toEqual([[2025, 15, 5, 10]]);
  });
});

describe("employeeFileName", () => {
  it("names the file after the cédula and keeps it free of unsafe characters", () => {
    expect(employeeFileName("1053")).toBe("Hoja_1053.xlsx");
    expect(employeeFileName('10/5"3 ñ')).toBe("Hoja_1053.xlsx");
    expect(employeeFileName("///")).toBe("Hoja_empleado.xlsx");
  });
});
