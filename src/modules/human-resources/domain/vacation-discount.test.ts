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
import type { DocumentEmployee } from "./document-types";

const employee = {
  fullName: "Luis Fernando Pineda Moreno",
  cedula: "1053348102",
  position: "MOSTRADOR",
  companyId: "empresa-1",
} as DocumentEmployee;

const filled = () => ({
  ...descuentoVacacionesDefaults(employee),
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
  it("prefills employee data and the employer of the format", () => {
    const d = descuentoVacacionesDefaults(employee);
    expect(d.nombre).toBe(employee.fullName);
    expect(d.cedula).toBe(employee.cedula);
    expect(d.empresaId).toBe("empresa-1");
    expect(d.empleador).toBe("FABIAN LEONARDO PAEZ LANCHEROS");
    expect(d.empleadorNit).toBe("74439231-1");
    expect(d.empresaNombre).toBe("Comercializadora El Imperio");
    expect(d.direccion).toBe("CRA. 12 Nº 10-03");
    expect(d.desde).toBe("");
    expect(d.hasta).toBe("");
    expect(d.dias).toBe("");
    expect(d.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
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
    expect(dvFechaCarta("2026-10-02")).toBe("Chiquinquirá, 2 de octubre de 2026");
  });

  it("leaves a blank when there is no date", () => {
    expect(dvFechaCarta("")).toBe("Chiquinquirá, ___________________");
  });
});

describe("descuentoVacacionesCuerpo", () => {
  it("fills the authorization paragraph of the format", () => {
    expect(descuentoVacacionesCuerpo(filled())).toBe("Yo LUIS FERNANDO PINEDA MORENO identificado con número de cédula 1053348102 de Chiquinquirá autorizo al empleador FABIAN LEONARDO PAEZ LANCHEROS con NIT. 74439231-1 a descontar los días no laborados que son del 13 de octubre al 15 de octubre de 2026 por el tiempo que corresponde a 3 días de mis VACACIONES.");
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
      "Chiquinquirá, 22 de octubre de 2026",
      "Señores:",
      "FABIAN LEONARDO PAEZ LANCHEROS",
      "CRA. 12 Nº 10-03",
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
    expect(c.fechaLinea).toBe("Chiquinquirá, 22 de octubre de 2026");
    expect(c.destinatario[0]).toEqual({ text: "Señores:" });
    expect(c.destinatario[1]).toEqual({ text: "FABIAN LEONARDO PAEZ LANCHEROS", bold: true });
    expect(c.asunto).toBe(DV_ASUNTO);
    expect(c.cuerpo.map((x) => x.text).join("")).toBe(descuentoVacacionesCuerpo(filled()));
    expect(c.cuerpo.at(-1)).toEqual({ text: "VACACIONES.", bold: true });
    expect(c.pieFirma).toEqual([{ text: "C.C. 1053348102" }]);
  });
});
