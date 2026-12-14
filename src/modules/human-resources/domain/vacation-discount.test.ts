import { describe, expect, it } from "vitest";

import {
  DV_ASUNTO,
  descuentoVacacionesCuerpo,
  descuentoVacacionesDefaults,
  dvCarta,
  descuentoVacacionesText,
  dvFechaCarta,
  isDescuentoVacaciones,
  validateDescuentoVacaciones,
} from "./vacation-discount";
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
  ...descuentoVacacionesDefaults(employee, company),
  fecha: "2026-10-22",
  cedulaLugar: "Chiquinquirá",
  desde: "2026-10-13",
  hasta: "2026-10-15",
  dias: "3",
});

describe("isDescuentoVacaciones", () => {
  it("detects by category or by name", () => {
    expect(isDescuentoVacaciones({ category: "descuento_vacaciones", name: "X" })).toBe(true);
    expect(isDescuentoVacaciones({ category: "permiso", name: "Permiso descuento de vacaciones" })).toBe(true);
    expect(isDescuentoVacaciones({ category: "otros", name: "Vacaciones con descuento" })).toBe(true);
    expect(isDescuentoVacaciones({ category: "permiso", name: "Permiso" })).toBe(false);
    expect(isDescuentoVacaciones({ category: "otros", name: "Vacaciones" })).toBe(false);
  });
});

describe("descuentoVacacionesDefaults", () => {
  it("prefills employee data and the employer from the company of the employee", () => {
    const d = descuentoVacacionesDefaults(employee, company);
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
    expect(d.dias).toBe("");
    expect(d.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("leaves the employer empty, without hardcoded values, when there is no company", () => {
    const d = descuentoVacacionesDefaults({ ...employee, companyId: null });
    expect(d).toMatchObject({ empresaId: null, empleador: "", empleadorNit: "", empresaNombre: "", direccion: "", ciudad: "" });
  });

  it("leaves empty only what the company lacks", () => {
    const d = descuentoVacacionesDefaults(employee, { ...company, legalRepresentative: null, address: null, city: null });
    expect(d).toMatchObject({ empleador: "", direccion: "", ciudad: "", empresaNombre: "Comercializadora Andina SAS", empleadorNit: "900123456-1" });
  });
});

describe("validateDescuentoVacaciones", () => {
  it("accepts a complete input", () => {
    expect(validateDescuentoVacaciones(filled())).toBe(null);
  });

  it("requires name, id, both dates and the days", () => {
    for (const key of ["nombre", "cedula", "desde", "hasta", "dias"] as const) {
      expect(typeof validateDescuentoVacaciones({ ...filled(), [key]: "  " })).toBe("string");
    }
  });

  it("rejects an end date before the start date", () => {
    expect(typeof validateDescuentoVacaciones({ ...filled(), desde: "2026-10-15", hasta: "2026-10-13" })).toBe("string");
  });

  it("rejects a non positive or non integer number of days", () => {
    for (const dias of ["0", "-2", "1.5", "tres"]) {
      expect(typeof validateDescuentoVacaciones({ ...filled(), dias })).toBe("string");
    }
  });
});

describe("dvFechaCarta", () => {
  it("writes the city and the long date", () => {
    expect(dvFechaCarta("2026-10-02", "Tunja")).toBe("Tunja, 2 de octubre de 2026");
  });

  it("prints only the date when the city is empty", () => {
    expect(dvFechaCarta("2026-10-02", "")).toBe("2 de octubre de 2026");
  });

  it("leaves a blank when there is no date", () => {
    expect(dvFechaCarta("", "Tunja")).toBe("Tunja, ___________________");
    expect(dvFechaCarta("", "")).toBe("___________________");
  });

  it("keeps the city of the letters shared before the city was stored", () => {
    expect(dvFechaCarta("2026-10-02", undefined)).toBe("Chiquinquirá, 2 de octubre de 2026");
  });
});

describe("descuentoVacacionesCuerpo", () => {
  it("fills the authorization paragraph of the format", () => {
    expect(descuentoVacacionesCuerpo(filled())).toBe("Yo LUIS FERNANDO PINEDA MORENO identificado con número de cédula 1053348102 de Chiquinquirá autorizo al empleador ANA MARIA RUIZ con NIT. 900123456-1 a descontar los días no laborados que son del 13 de octubre al 15 de octubre de 2026 por el tiempo que corresponde a 3 días de mis VACACIONES.");
  });

  it("names both years when the period crosses the year", () => {
    const body = descuentoVacacionesCuerpo({
      ...filled(),
      desde: "2026-12-30",
      hasta: "2027-01-02",
    });
    expect(body).toMatch(/del 30 de diciembre de 2026 al 2 de enero de 2027 por/);
  });

  it("uses blanks for missing data", () => {
    const body = descuentoVacacionesCuerpo({ ...filled(), cedulaLugar: "", desde: "", dias: "" });
    expect(body).toMatch(/de _____________ autorizo/);
    expect(body).toMatch(/del _______ de ______________ al 15 de octubre de 2026/);
    expect(body).toMatch(/a _____ días/);
  });
});

describe("descuentoVacacionesText", () => {
  it("contains the date, recipient, subject and body", () => {
    const text = descuentoVacacionesText(filled());
    for (const part of [
      "Tunja, 22 de octubre de 2026",
      "Señores:",
      "ANA MARIA RUIZ",
      "CRA. 5 Nº 6-07",
      DV_ASUNTO,
      "del 13 de octubre al 15 de octubre de 2026",
      "Atentamente,",
      "C.C. 1053348102",
    ]) {
      expect(text.includes(part)).toBeTruthy();
    }
  });
});

describe("dvCarta", () => {
  it("maps the letter with the employer and VACACIONES. in bold", () => {
    const c = dvCarta(filled());
    expect(c.fechaLinea).toBe("Tunja, 22 de octubre de 2026");
    expect(c.destinatario[0]).toEqual({ text: "Señores:" });
    expect(c.destinatario[1]).toEqual({ text: "ANA MARIA RUIZ", bold: true });
    expect(c.asunto).toBe(DV_ASUNTO);
    expect(c.cuerpo.map((x) => x.text).join("")).toBe(descuentoVacacionesCuerpo(filled()));
    expect(c.cuerpo.at(-1)).toEqual({ text: "VACACIONES.", bold: true });
    expect(c.pieFirma).toEqual([{ text: "C.C. 1053348102" }]);
  });

  it("does not print an empty address line and drops the comma without a city", () => {
    const c = dvCarta({ ...filled(), direccion: "", ciudad: "" });
    expect(c.fechaLinea).toBe("22 de octubre de 2026");
    expect(c.destinatario.map((l) => l.text)).toEqual(["Señores:", "ANA MARIA RUIZ", "Comercializadora Andina SAS"]);
    expect(descuentoVacacionesText({ ...filled(), direccion: "", ciudad: "" }).split("\n")[0]).toBe("22 de octubre de 2026");
  });

  it("renders a letter shared before the employer data existed exactly as it was", () => {
    const { ciudad: _ciudad, ...legacy } = filled();
    void _ciudad;
    expect(dvCarta(legacy).fechaLinea).toBe("Chiquinquirá, 22 de octubre de 2026");
  });
});
