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
import type { DocumentEmployee } from "./document-types";

const employee = {
  fullName: "Luis Fernando Pineda Moreno",
  cedula: "1053348102",
  position: "MOSTRADOR",
  companyId: "empresa-1",
} as DocumentEmployee;

const filled = () => ({
  ...diasNoLaboradosDefaults(employee),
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
  it("prefills employee data and the employer of the format", () => {
    const d = diasNoLaboradosDefaults(employee);
    expect(d.nombre).toBe(employee.fullName);
    expect(d.cedula).toBe(employee.cedula);
    expect(d.empresaId).toBe("empresa-1");
    expect(d.empleador).toBe("FABIAN LEONARDO PAEZ LANCHEROS");
    expect(d.empleadorNit).toBe("74.439.231");
    expect(d.empresaNombre).toBe("Comercializadora El Imperio");
    expect(d.desde).toBe("");
    expect(d.hasta).toBe("");
    expect(d.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(quincenaDe(d.fecha)).toEqual({ quincena: d.quincena, mes: d.quincenaMes });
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
    expect(plain(segs)).toBe("Yo LUIS FERNANDO PINEDA MORENO identificado con cedula número 1053348102 de Chiquinquirá autoriza al empleador FABIAN LEONARDO PAEZ LANCHEROS con NIT. 74.439.231, descontar, el día NO laborado que es del 5 al 6 de octubre de 2026 correspondiente a la primera quincena del mes de octubre.");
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
      { text: "FABIAN LEONARDO PAEZ LANCHEROS", bold: true },
      { text: "Comercializadora El Imperio" },
      { text: "Chiquinquirá" },
    ]);
    expect(c.fechaLinea).toBe("Chiquinquirá, 22 de octubre de 2026");
    expect(c.asunto).toBe(DNL_ASUNTO);
    expect(c.despedida).toBe("Atentamente");
  });
});

describe("diasNoLaboradosText", () => {
  it("contains the date, recipient, subject, body and signature", () => {
    const text = diasNoLaboradosText(filled());
    for (const part of [
      "Chiquinquirá, 22 de octubre de 2026",
      "Señores",
      DNL_ASUNTO,
      "el día NO laborado que es del 5 al 6 de octubre de 2026",
      "C.C. 1053348102",
    ]) {
      expect(text.includes(part)).toBeTruthy();
    }
  });
});
