import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentEmployee } from "./document-types";
import { calcNomina, fmtIngreso, fmtNum, isNomina, mesNombre, nominaDefaults, nominaText, validateNomina } from "./payroll-slip";

const employee = { fullName: "Luis Fernando Pineda Moreno", cedula: "1053348102", hireDate: "2024-03-15", municipality: null } as DocumentEmployee;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12, 10));
});
afterEach(() => vi.useRealTimers());

describe("nominaDefaults", () => {
  // Quirk kept on purpose: the transport allowance always starts at 200000.
  it("starts with the fixed 200000 allowance, 30 days and 4% health and pension", () => {
    expect(nominaDefaults(employee)).toEqual({
      nombre: "Luis Fernando Pineda Moreno",
      cedula: "1053348102",
      expedicion: "Chiquinquirá",
      fechaIngreso: "2024-03-15",
      mes: 11,
      anio: 2026,
      salario: 0,
      auxilio: 200000,
      dias: 30,
      tasaSalud: 0.04,
      tasaPension: 0.04,
      otrasDeducciones: 0,
    });
  });
  it("takes the issue place from the municipality and leaves the hire date empty without one", () => {
    const d = nominaDefaults({ ...employee, municipality: "Tunja", hireDate: null });
    expect(d.expedicion).toBe("Tunja");
    expect(d.fechaIngreso).toBe("");
  });
});

describe("calcNomina", () => {
  const input = { ...nominaDefaults(employee), salario: 1_423_500, dias: 15, otrasDeducciones: 10_000 };
  it("prorates salary and allowance over 30 days and deducts on the salary earned only", () => {
    expect(calcNomina(input)).toEqual({
      devengado: 711_750,
      auxTransporte: 100_000,
      totalDevengado: 811_750,
      salud: 28_470,
      pension: 28_470,
      totalDeducciones: 66_940,
      neto: 744_810,
    });
  });
  it("pays the full month for 30 days", () => {
    const calc = calcNomina({ ...input, dias: 30, otrasDeducciones: 0 });
    expect(calc.devengado).toBe(1_423_500);
    expect(calc.auxTransporte).toBe(200_000);
    expect(calc.neto).toBe(1_623_500 - 56_940 - 56_940);
  });
});

describe("validateNomina / isNomina", () => {
  it("asks for salary and days", () => {
    expect(validateNomina({ ...nominaDefaults(employee), salario: 1 })).toBeNull();
    expect(validateNomina(nominaDefaults(employee))).toBe("Ingresa el salario y el número de días.");
    expect(validateNomina({ ...nominaDefaults(employee), salario: 1, dias: 0 })).toBe("Ingresa el salario y el número de días.");
  });
  it("detects by category or by name, with or without the accent", () => {
    expect(isNomina({ category: "nomina", name: "X" })).toBe(true);
    expect(isNomina({ category: "otros", name: "Recibo de nómina" })).toBe(true);
    expect(isNomina({ category: "otros", name: "NOMINA" })).toBe(true);
    expect(isNomina({ category: "otros", name: "Contrato" })).toBe(false);
  });
});

describe("formats", () => {
  it("names the month in capitals and writes the hire date", () => {
    expect(mesNombre(2)).toBe("MARZO");
    expect(mesNombre(12)).toBe("");
    expect(fmtIngreso("2024-03-15")).toBe("MARZO 15 - 2024");
    expect(fmtIngreso("")).toBe("");
  });
  it("writes thousands with dots and nothing for zero", () => {
    expect(fmtNum(1_423_500)).toBe("1.423.500");
    expect(fmtNum(0)).toBe("");
  });
});

describe("nominaText", () => {
  it("lists the receipt", () => {
    const input = { ...nominaDefaults(employee), salario: 1_423_500, dias: 15, mes: 2 };
    const text = nominaText(input, calcNomina(input));
    expect(text.startsWith("RECIBO DE PAGO MENSUAL DE NOMINA\nMES DE MARZO DE 2026\n\nNOMINA: LUIS FERNANDO PINEDA MORENO\nC.C. 1053348102 DE CHIQUINQUIRÁ\nINGRESO: MARZO 15 - 2024")).toBe(true);
    expect(text).toMatch(/SALARIO: \$\s1\.423\.500\nN° DÍAS: 15/);
    expect(text).toMatch(/NETO PAGO: \$\s/);
  });
});
