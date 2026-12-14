import { describe, expect, it } from "vitest";

import {
  DNL_ASUNTO,
  diasNoLaboradosCarta,
  diasNoLaboradosCuerpo,
  diasNoLaboradosDefaults,
  diasNoLaboradosText,
  isDiasNoLaborados,
  quincenaDe,
  validateDiasNoLaborados,
} from "./unworked-days";
import type { DocumentCompany, DocumentEmployee } from "./document-types";

const employee = {
  fullName: "Luis Fernando Pineda Moreno",
  cedula: "1053348102",
  position: "MOSTRADOR",
  companyId: "empresa-1",
} as DocumentEmployee;

const company: DocumentCompany = {
  id: "empresa-1",
  name: "Comercializadora Andina SAS",
  nit: "900123456-1",
  logoPath: null,
  legalRepresentative: "ANA MARIA RUIZ",
  address: "CRA. 5 Nº 6-07",
  city: "Tunja",
};

const filled = () => ({
  ...diasNoLaboradosDefaults(employee, company),
  fecha: "2026-10-22",
  cedulaLugar: "Chiquinquirá",
  desde: "2026-10-05",
  hasta: "2026-10-06",
  quincena: "primera" as const,
  quincenaMes: "10",
});

const plain = (segs: { text: string }[]) => segs.map((s) => s.text).join("");

describe("isDiasNoLaborados", () => {
  it("detects by category or by name", () => {
    expect(isDiasNoLaborados({ category: "dias_no_laborados", name: "X" })).toBe(true);
    expect(isDiasNoLaborados({ category: "permiso", name: "Permiso días no laborados" })).toBe(true);
    expect(isDiasNoLaborados({ category: "otros", name: "Descuento dias no laborados" })).toBe(true);
    expect(isDiasNoLaborados({ category: "permiso", name: "Permiso" })).toBe(false);
    expect(isDiasNoLaborados({ category: "descuento_vacaciones", name: "Descuento de vacaciones" })).toBe(false);
  });
});

describe("quincenaDe", () => {
  it("returns the fortnight and month of a date", () => {
    expect(quincenaDe("2026-10-15")).toEqual({ quincena: "primera", mes: "10" });
    expect(quincenaDe("2026-10-16")).toEqual({ quincena: "segunda", mes: "10" });
    expect(quincenaDe("")).toEqual({ quincena: "", mes: "" });
  });
});

describe("diasNoLaboradosDefaults", () => {
  it("prefills employee data and the employer from the company of the employee", () => {
    const d = diasNoLaboradosDefaults(employee, company);
    expect(d.nombre).toBe(employee.fullName);
    expect(d.cedula).toBe(employee.cedula);
    expect(d.empresaId).toBe("empresa-1");
    expect(d.empleador).toBe("ANA MARIA RUIZ");
    expect(d.empleadorNit).toBe("900123456-1");
    expect(d.empresaNombre).toBe("Comercializadora Andina SAS");
    expect(d.direccion).toBe("CRA. 5 Nº 6-07");
    expect(d.ciudad).toBe("Tunja");
    expect(d.desde).toBe("");
    expect(d.hasta).toBe("");
    expect(d.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(quincenaDe(d.fecha)).toEqual({ quincena: d.quincena, mes: d.quincenaMes });
  });

  it("leaves the employer empty, without hardcoded values, when there is no company", () => {
    const d = diasNoLaboradosDefaults({ ...employee, companyId: null });
    expect(d).toMatchObject({ empresaId: null, empleador: "", empleadorNit: "", empresaNombre: "", direccion: "", ciudad: "" });
  });
});

describe("validateDiasNoLaborados", () => {
  it("accepts a complete input", () => {
    expect(validateDiasNoLaborados(filled())).toBe(null);
  });

  it("requires name, id, both dates, fortnight and month", () => {
    for (const key of ["nombre", "cedula", "desde", "hasta", "quincena", "quincenaMes"] as const) {
      expect(typeof validateDiasNoLaborados({ ...filled(), [key]: "" })).toBe("string");
    }
  });

  it("rejects an end date before the start date", () => {
    expect(typeof validateDiasNoLaborados({ ...filled(), desde: "2026-10-06", hasta: "2026-10-05" })).toBe("string");
  });
});

describe("diasNoLaboradosCuerpo", () => {
  it("fills the paragraph of the format with NO in bold", () => {
    const segs = diasNoLaboradosCuerpo(filled());
    expect(plain(segs)).toBe("Yo LUIS FERNANDO PINEDA MORENO identificado con cedula número 1053348102 de Chiquinquirá autoriza al empleador ANA MARIA RUIZ con NIT. 900123456-1, descontar, el día NO laborado que es del 5 al 6 de octubre de 2026 correspondiente a la primera quincena del mes de octubre.");
    expect(segs.filter((s) => s.bold).map((s) => s.text)).toEqual(["NO"]);
  });

  it("names both months when the period crosses the month", () => {
    const body = plain(
      diasNoLaboradosCuerpo({ ...filled(), desde: "2026-10-31", hasta: "2026-11-01" }),
    );
    expect(body).toMatch(/del 31 de octubre al 1 de noviembre de 2026 correspondiente/);
  });

  it("uses blanks for missing data", () => {
    const body = plain(
      diasNoLaboradosCuerpo({ ...filled(), cedulaLugar: "", desde: "", hasta: "", quincena: "" }),
    );
    expect(body).toMatch(/de ___________________ autoriza/);
    expect(body).toMatch(/del ______ al ______ de _______________ de 202_ correspondiente/);
    expect(body).toMatch(/a la ____________ quincena/);
  });
});

describe("diasNoLaboradosCarta", () => {
  it("keeps the recipient of the format with the employer in bold", () => {
    const c = diasNoLaboradosCarta(filled());
    expect(c.destinatario).toEqual([
      { text: "Señores" },
      { text: "ANA MARIA RUIZ", bold: true },
      { text: "Comercializadora Andina SAS" },
      { text: "CRA. 5 Nº 6-07" },
      { text: "Tunja" },
    ]);
    expect(c.fechaLinea).toBe("Tunja, 22 de octubre de 2026");
    expect(c.asunto).toBe(DNL_ASUNTO);
    expect(c.despedida).toBe("Atentamente");
  });

  it("does not print empty address or city lines and drops the comma without a city", () => {
    const c = diasNoLaboradosCarta({ ...filled(), direccion: "", ciudad: "" });
    expect(c.destinatario.map((l) => l.text)).toEqual(["Señores", "ANA MARIA RUIZ", "Comercializadora Andina SAS"]);
    expect(c.fechaLinea).toBe("22 de octubre de 2026");
  });

  it("renders a letter shared before the employer data existed exactly as it was", () => {
    const { ciudad: _ciudad, direccion: _direccion, ...legacy } = filled();
    void _ciudad;
    void _direccion;
    const c = diasNoLaboradosCarta(legacy);
    expect(c.destinatario.map((l) => l.text)).toEqual(["Señores", "ANA MARIA RUIZ", "Comercializadora Andina SAS", "Chiquinquirá"]);
    expect(c.fechaLinea).toBe("Chiquinquirá, 22 de octubre de 2026");
  });
});

describe("diasNoLaboradosText", () => {
  it("contains the date, recipient, subject, body and signature", () => {
    const text = diasNoLaboradosText(filled());
    for (const part of [
      "Tunja, 22 de octubre de 2026",
      "Señores",
      DNL_ASUNTO,
      "el día NO laborado que es del 5 al 6 de octubre de 2026",
      "C.C. 1053348102",
    ]) {
      expect(text.includes(part)).toBeTruthy();
    }
  });
});
