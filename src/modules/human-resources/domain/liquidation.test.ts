import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import {
  calcLiquidacion,
  constanciaLine,
  fmtCiudadFecha,
  fmtCOP,
  fmtFechaLarga,
  fmtTasa,
  isLiquidacion,
  legacyDependenciaCompany,
  legacyEmpresaId,
  liquidacionDefaults,
  liquidacionLogoPath,
  liquidacionText,
  pazYSalvoLine,
  selectDependencia,
  validateLiquidacion,
} from "./liquidation";

const noEmployer = { legalRepresentative: null, address: null, city: null };

const companies: DocumentCompany[] = [
  { id: "c-pla", name: "Plantuladora El Imperio", nit: null, logoPath: "logos/pla.png", ...noEmployer },
  { id: "c-tra", name: "Transportes El Imperio SAS", nit: null, logoPath: "logos/tra.png", ...noEmployer },
  { id: "c-com", name: "Comercializadora El Imperio 1 SAS", nit: null, logoPath: null, ...noEmployer },
  { id: "c-fab", name: "Fabian Páez", nit: null, logoPath: "logos/fab.png", ...noEmployer },
  { id: "c-san", name: "Sandra Páez", nit: null, logoPath: "logos/san.png", ...noEmployer },
  { id: "c-val", name: "VALENTINA PAEZ PAEZ", nit: null, logoPath: null, ...noEmployer },
];

const employee: DocumentEmployee = {
  id: "e1",
  fullName: "Luis Fernando Pineda Moreno",
  firstName: null,
  lastName: null,
  cedula: "1053348102",
  companyId: "c-tra",
  position: "Conductor",
  hireDate: "2026-01-01",
  contractEndDate: null,
  exitDate: "2026-03-01",
  phone: null,
  landline: null,
  idType: "cc",
  gender: null,
  email: null,
  municipality: null,
  workLocation: null,
  workSchedule: null,
  address: null, contractType: null, idIssuePlace: null, bankName: null, bankAccountType: null, bankAccountNumber: null,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12, 10));
});
afterEach(() => vi.useRealTimers());

describe("calcLiquidacion", () => {
  const base = { ...liquidacionDefaults(employee, companies[1]), salario: 1_423_500, auxilio: 200_000 };

  it("pays a full year: cesantías and prima on salary + auxilio, vacations on salary over 720", () => {
    const full = { ...base, diasCesantias: 360, diasIntereses: 360, diasPrima: 360, diasVacaciones: 360 };
    expect(calcLiquidacion(full)).toEqual({
      base: 1_623_500,
      cesantias: 1_623_500,
      valorCesantias: 1_623_500,
      intereses: 194_820,
      prima: 1_623_500,
      vacaciones: 711_750,
      total: 4_153_570,
    });
  });

  it("prorates each concept by its own days and rounds to the peso", () => {
    const part = { ...base, diasCesantias: 100, diasIntereses: 100, diasPrima: 100, diasVacaciones: 100 };
    expect(calcLiquidacion(part)).toEqual({
      base: 1_623_500,
      cesantias: 450_972,
      valorCesantias: 450_972,
      intereses: 15_032,
      prima: 450_972,
      vacaciones: 197_708,
      total: 1_114_684,
    });
  });

  it("uses the typed cesantías value for the interest when there is one", () => {
    const calc = calcLiquidacion({ ...base, diasCesantias: 360, diasIntereses: 360, diasPrima: 0, diasVacaciones: 0, valorCesantias: 1_000_000 });
    expect(calc.valorCesantias).toBe(1_000_000);
    expect(calc.intereses).toBe(120_000);
  });

  it("is zero for a concept whose divisor is not valid", () => {
    const calc = calcLiquidacion({ ...base, diasCesantias: 100, divCesantias: 0 });
    expect(calc.cesantias).toBe(0);
  });
});

describe("liquidacionDefaults", () => {
  // Quirk kept on purpose: prima and cesantías default to the total service days.
  it("starts every concept with the total service days, hire date to exit date inclusive", () => {
    const d = liquidacionDefaults(employee, companies[1]);
    expect(d.fechaIngreso).toBe("2026-01-01");
    expect(d.fechaHasta).toBe("2026-03-01");
    expect(d.diasServicio).toBe(60);
    expect([d.diasCesantias, d.diasIntereses, d.diasPrima, d.diasVacaciones]).toEqual([60, 60, 60, 60]);
    expect([d.divCesantias, d.divIntereses, d.divPrima, d.divVacaciones]).toEqual([360, 360, 360, 720]);
    expect(d.tasaIntereses).toBe(0.12);
    expect(d.valorCesantias).toBeNull();
    expect(d.salario).toBe(0);
    expect(d.auxilio).toBe(0);
  });

  it("ends today without an exit date and has zero days without a hire date", () => {
    expect(liquidacionDefaults({ ...employee, exitDate: null }, undefined).fechaHasta).toBe("2026-12-12");
    const d = liquidacionDefaults({ ...employee, hireDate: null }, undefined);
    expect(d.fechaIngreso).toBe("");
    expect(d.diasServicio).toBe(0);
  });

  it("defaults the city, the date and the personal data", () => {
    const d = liquidacionDefaults(employee, companies[1]);
    expect(d.ciudad).toBe("Chiquinquirá");
    expect(liquidacionDefaults({ ...employee, municipality: "Tunja" }, undefined).ciudad).toBe("Tunja");
    expect(d.fecha).toBe("2026-12-12");
    expect([d.nombre, d.cedula, d.cargo]).toEqual(["Luis Fernando Pineda Moreno", "1053348102", "Conductor"]);
  });

  it("preselects the company of the employee, with its name in the document", () => {
    const d = liquidacionDefaults(employee, companies[1]);
    expect(d.empresaId).toBe("c-tra");
    expect(d.dependencia).toBe("Transportes El Imperio SAS");
    expect(d.dependenciaKey).toBeUndefined();
  });

  it("uses no company when the employee has none, whatever its position", () => {
    for (const e of [employee, { ...employee, position: "Islero" }]) {
      const d = liquidacionDefaults(e, undefined);
      expect(d.empresaId).toBeNull();
      expect(d.dependencia).toBe("");
    }
  });
});

describe("selectDependencia", () => {
  const input = liquidacionDefaults(employee, companies[1]);

  it("takes the id and the name from the chosen company", () => {
    const next = selectDependencia(input, "c-fab", companies);
    expect(next.empresaId).toBe("c-fab");
    expect(next.dependencia).toBe("Fabian Páez");
  });
  it("clears both with 'Sin empresa' and drops a legacy key", () => {
    const next = selectDependencia({ ...input, dependenciaKey: "fabian" }, null, companies);
    expect(next.empresaId).toBeNull();
    expect(next.dependencia).toBe("");
    expect(next.dependenciaKey).toBeUndefined();
  });
  it("keeps everything else of the input", () => {
    expect(selectDependencia({ ...input, salario: 5 }, "c-san", companies).salario).toBe(5);
  });
});

describe("liquidacionLogoPath", () => {
  it("takes the logo of the selected company", () => {
    expect(liquidacionLogoPath({ empresaId: "c-tra" }, companies, "logos/islero.png")).toBe("logos/tra.png");
    expect(liquidacionLogoPath({ empresaId: "c-com" }, companies, "logos/islero.png")).toBeNull();
  });
  it("has no logo without a company, or when the company is gone", () => {
    expect(liquidacionLogoPath({ empresaId: null }, companies, "logos/islero.png")).toBeNull();
    expect(liquidacionLogoPath({ empresaId: "c-gone" }, companies, "logos/islero.png")).toBeNull();
  });
});

// Documents shared before the selector existed keep their logo through the old keys.
describe("legacy dependency keys", () => {
  it("find the company by the old name match", () => {
    expect(legacyDependenciaCompany("transportes", companies)?.id).toBe("c-tra");
    expect(legacyDependenciaCompany("fabian", companies)?.id).toBe("c-fab");
    expect(legacyDependenciaCompany("sandra", companies)?.id).toBe("c-san");
    expect(legacyDependenciaCompany("comercializadora", companies)?.id).toBe("c-com");
    expect(legacyDependenciaCompany("plantuladora", companies)?.id).toBe("c-pla");
    expect(legacyDependenciaCompany("fabian", [{ ...companies[3]!, name: "FABIÁN LEONARDO" }])?.name).toBe("FABIÁN LEONARDO");
  });
  it("have no company for 'ninguna', the station, unknown keys or an empty list", () => {
    expect(legacyDependenciaCompany("ninguna", companies)).toBeUndefined();
    expect(legacyDependenciaCompany("eds", companies)).toBeUndefined();
    expect(legacyDependenciaCompany("otra", companies)).toBeUndefined();
    expect(legacyDependenciaCompany("transportes", [])).toBeUndefined();
  });
  it("keep the logo of an old document: company logo, islero logo for the station, none otherwise", () => {
    const old = { empresaId: null };
    expect(liquidacionLogoPath({ ...old, dependenciaKey: "transportes" }, companies, "logos/islero.png")).toBe("logos/tra.png");
    expect(liquidacionLogoPath({ ...old, dependenciaKey: "eds" }, companies, "logos/islero.png")).toBe("logos/islero.png");
    expect(liquidacionLogoPath({ ...old, dependenciaKey: "eds" }, companies, undefined)).toBeNull();
    expect(liquidacionLogoPath({ ...old, dependenciaKey: "ninguna" }, companies, "logos/islero.png")).toBeNull();
  });
  it("lose to the selected company", () => {
    expect(liquidacionLogoPath({ empresaId: "c-fab", dependenciaKey: "transportes" }, companies, null)).toBe("logos/fab.png");
  });
  it("resolve to a company id so an old document can be edited with the selector", () => {
    expect(legacyEmpresaId({ empresaId: null, dependenciaKey: "sandra" }, companies)).toBe("c-san");
    expect(legacyEmpresaId({ empresaId: "c-tra", dependenciaKey: "sandra" }, companies)).toBe("c-tra");
    expect(legacyEmpresaId({ empresaId: null, dependenciaKey: "eds" }, companies)).toBeNull();
  });
});

describe("isLiquidacion / validateLiquidacion", () => {
  it("detects by category or by name", () => {
    expect(isLiquidacion({ category: "liquidacion", name: "X" })).toBe(true);
    expect(isLiquidacion({ category: "retiro", name: "Liquidación" })).toBe(true);
    expect(isLiquidacion({ category: "retiro", name: "LIQUIDACION final" })).toBe(true);
    expect(isLiquidacion({ category: "retiro", name: "Carta de renuncia" })).toBe(false);
    expect(isLiquidacion({})).toBe(false);
  });
  it("asks for the salary and for coherent dates", () => {
    const ok = { ...liquidacionDefaults(employee, undefined), salario: 1_000_000 };
    expect(validateLiquidacion(ok)).toBeNull();
    expect(validateLiquidacion({ ...ok, salario: 0 })).toBe("Ingresa el salario básico mensual.");
    expect(validateLiquidacion({ ...ok, fechaIngreso: "" })).toBe("Revisa las fechas de ingreso y retiro.");
    expect(validateLiquidacion({ ...ok, fechaHasta: "2025-12-31" })).toBe("Revisa las fechas de ingreso y retiro.");
  });
});

describe("formats", () => {
  it("formats pesos with the es-CO currency and no decimals", () => {
    expect(fmtCOP(1_623_500).replace(/\s/g, " ")).toBe("$ 1.623.500");
    expect(fmtCOP(Number.NaN).replace(/\s/g, " ")).toBe("$ 0");
  });
  it("writes the rate with a comma", () => {
    expect(fmtTasa(0.12)).toBe("0,12");
  });
  it("writes long dates in capitals", () => {
    expect(fmtFechaLarga("2026-09-07")).toBe("SEPTIEMBRE 07 2026");
    expect(fmtFechaLarga("")).toBe("");
    expect(fmtCiudadFecha("Chiquinquirá", "2026-09-10")).toBe("CHIQUINQUIRÁ, SEPTIEMBRE 10 DE 2026");
    expect(fmtCiudadFecha("Chiquinquirá", "")).toBe("CHIQUINQUIRÁ");
  });
});

describe("liquidacionText", () => {
  const input = {
    ...liquidacionDefaults(employee, companies[1]),
    fecha: "2026-03-02",
    salario: 1_423_500,
    auxilio: 200_000,
    observaciones: "  Pendiente de dotación ",
  };
  const text = liquidacionText(input, calcLiquidacion(input));

  it("lists the header data in capitals", () => {
    expect(text).toContain("LIQUIDACIÓN\n\nCIUDAD Y FECHA: CHIQUINQUIRÁ, MARZO 02 DE 2026");
    expect(text).toContain("DEPENDENCIA: TRANSPORTES EL IMPERIO SAS");
    expect(text).toContain("NOMBRE DEL TRABAJADOR: LUIS FERNANDO PINEDA MORENO");
    expect(text).toContain("CÉDULA: 1053348102 DE CHIQUINQUIRÁ");
    expect(text).toContain("FECHA DE INGRESO: ENERO 01 2026\nHASTA: MARZO 01 2026\nNÚMERO DÍAS SERVICIO: 60");
  });
  it("spells out each concept formula and the total", () => {
    expect(text).toMatch(/1 CESANTÍAS: 60\/360 x \$\s1\.623\.500 = \$\s270\.583/);
    expect(text).toMatch(/4 VACACIONES: 60\/720 x \$\s1\.423\.500 = \$\s118\.625/);
    expect(text).toMatch(/TOTAL LIQUIDACIÓN: \$\s/);
  });
  it("adds the trimmed note and the closing statements", () => {
    expect(text).toContain("NOTA: Pendiente de dotación\n\nHAGO CONSTAR");
    expect(text).toContain(pazYSalvoLine(input));
    expect(text.endsWith(constanciaLine(input))).toBe(true);
    expect(pazYSalvoLine(input)).toBe("QUE TRANSPORTES EL IMPERIO SAS HA QUEDADO TOTALMENTE A PAZ Y SALVO, CONMIGO POR TODO CONCEPTO RECIBIENDO MI LIQUIDACIÓN A ENTERA SATISFACCIÓN");
    expect(constanciaLine(input)).toBe("EN CONSTANCIA FIRMO EN CHIQUINQUIRÁ A LOS 01 DÍAS DEL MES DE MARZO DE 2026");
  });
  it("omits the note when there is none", () => {
    const without = liquidacionText({ ...input, observaciones: "" }, calcLiquidacion(input));
    expect(without).not.toContain("NOTA:");
  });
});
