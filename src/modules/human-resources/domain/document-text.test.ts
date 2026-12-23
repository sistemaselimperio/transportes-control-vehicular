import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import {
  DOC_CATEGORIES,
  DOC_VARIABLES,
  categoryLabel,
  docBlocks,
  docValues,
  fillTemplate,
  renderDocument,
  tableColumnWeights,
} from "./document-text";

const employee: DocumentEmployee = {
  id: "e1",
  fullName: "LUIS FERNANDO PINEDA MORENO",
  firstName: "Luis Fernando",
  lastName: "Pineda Moreno",
  cedula: "1053348102",
  companyId: "c1",
  position: "MOSTRADOR",
  hireDate: "2024-03-15",
  contractEndDate: null,
  exitDate: null,
  phone: "3101234567",
  landline: null,
  idType: "cc",
  gender: null,
  email: null,
  municipality: "Chiquinquirá",
  workLocation: "Sede principal",
  workSchedule: "6:00am - 4:00pm",
  address: null, contractType: null, idIssuePlace: null, bankName: null, bankAccountType: null, bankAccountNumber: null,
};
const company: DocumentCompany = { id: "c1", name: "Transportes El Imperio SAS", nit: "901838598-8", logoPath: null, legalRepresentative: null, address: null, city: null };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12, 10));
});
afterEach(() => vi.useRealTimers());

describe("docValues", () => {
  it("maps the employee and company to the template variables", () => {
    const v = docValues(employee, company);
    expect(v.NOMBRE).toBe("Luis Fernando");
    expect(v.APELLIDOS).toBe("Pineda Moreno");
    expect(v.NOMBRE_COMPLETO).toBe("LUIS FERNANDO PINEDA MORENO");
    expect(v.CEDULA).toBe("1053348102");
    expect(v.TIPO_DOCUMENTO).toBe("Cédula de ciudadanía");
    expect(v.CELULAR).toBe("3101234567");
    expect(v.TELEFONO).toBe("—");
    expect(v.EMAIL).toBe("—");
    expect(v.EMPRESA).toBe("Transportes El Imperio SAS");
    expect(v.NIT).toBe("901838598-8");
    expect(v.LUGAR_TRABAJO).toBe("Sede principal");
    expect(v.MUNICIPIO).toBe("Chiquinquirá");
    expect(v.HORARIO).toBe("6:00am - 4:00pm");
    expect(v.FECHA_INGRESO).toBe("15/mar/2024");
    expect(v.FECHA_FIN_CONTRATO).toBe("—");
    expect(v.FECHA_SALIDA).toBe("—");
    expect(v.LOGO).toBe("");
  });

  it("fills the date variables from today", () => {
    const v = docValues(employee, company);
    expect(v.HOY).toBe("12/dic/2026");
    expect(v.DIA).toBe("12");
    expect(v.MES).toBe("diciembre");
    expect(v["AÑO"]).toBe("2026");
    expect(v.LUGAR).toBe("Chiquinquirá");
  });

  it("falls back to splitting the full name and to the default company", () => {
    const v = docValues({ ...employee, firstName: null, lastName: "  " }, undefined);
    expect(v.NOMBRE).toBe("LUIS");
    expect(v.APELLIDOS).toBe("FERNANDO PINEDA MORENO");
    expect(v.EMPRESA).toBe("El Imperio");
    expect(v.NIT).toBe("—");
  });

  it("uses the work location when there is no municipality, and a dash when neither", () => {
    expect(docValues({ ...employee, municipality: null }, company).LUGAR).toBe("Sede principal");
    expect(docValues({ ...employee, municipality: null, workLocation: null }, company).LUGAR).toBe("—");
  });

  it("lists every variable the editor offers", () => {
    const v = docValues(employee, company);
    for (const variable of DOC_VARIABLES) expect(variable.key in v).toBe(true);
  });
});

describe("fillTemplate", () => {
  it("replaces known variables, also with inner spaces", () => {
    expect(fillTemplate("Señor {NOMBRE_COMPLETO}, C.C. { CEDULA }", employee, company)).toBe(
      "Señor LUIS FERNANDO PINEDA MORENO, C.C. 1053348102",
    );
  });
  it("keeps unknown variables as they are", () => {
    expect(fillTemplate("Hola {DESCONOCIDA} y {NOMBRE}", employee, company)).toBe("Hola {DESCONOCIDA} y Luis Fernando");
  });
  it("collapses four or more line breaks into three and trims", () => {
    expect(fillTemplate("\n\nA\n\n\n\n\nB\n\n", employee, company)).toBe("A\n\n\nB");
  });
  it("replaces the ñ variable", () => {
    expect(fillTemplate("Año {AÑO}", employee, company)).toBe("Año 2026");
  });
});

describe("renderDocument", () => {
  const ctx = { employee, company, extra: "" };

  it("renders the labor certificate", () => {
    const text = renderDocument("certificado", ctx);
    expect(text).toContain("TRANSPORTES EL IMPERIO SAS\nNIT: ____________________\nDepartamento de Recursos Humanos\n\n12/dic/2026\n\nCERTIFICACIÓN LABORAL");
    expect(text).toContain("labora en esta compañía desde el 15/mar/2024 desempeñando el cargo de MOSTRADOR.");
    expect(text.endsWith("Cordialmente,\n\n\n____________________________\nRecursos Humanos\n")).toBe(true);
  });

  it("appends the extra text as observations", () => {
    expect(renderDocument("certificado", { ...ctx, extra: " Para un banco " })).toContain("expide a solicitud del interesado.\n\nObservaciones: Para un banco");
  });

  it("puts the extra text in the body of a memo and leaves a blank line without it", () => {
    expect(renderDocument("memorando", { ...ctx, extra: "Llegó tarde" })).toContain("a continuación:\n\nLlegó tarde\n\nSe le recuerda");
    expect(renderDocument("memorando", ctx)).toContain("____________________________________________");
  });

  it("renders the contract clauses with schedule, place and term", () => {
    const text = renderDocument("contrato", ctx);
    expect(text).toContain("2. Jornada de trabajo: 6:00am - 4:00pm.");
    expect(text).toContain("3. Lugar de trabajo: Sede principal.");
    expect(text).toContain("5. Duración del contrato: término indefinido.");
    expect(renderDocument("contrato", { ...ctx, employee: { ...employee, contractEndDate: "2026-12-31" } })).toContain("hasta el 31/dic/2026");
  });

  it("uses the exit date, then the contract end, then today for a termination", () => {
    expect(renderDocument("terminacion", { ...ctx, employee: { ...employee, exitDate: "2026-12-20" } })).toContain("termina el 20/dic/2026");
    expect(renderDocument("terminacion", { ...ctx, employee: { ...employee, contractEndDate: "2026-12-31" } })).toContain("termina el 31/dic/2026");
    expect(renderDocument("terminacion", ctx)).toContain("termina el 12/dic/2026");
  });

  it("uses El Imperio when the employee has no company", () => {
    expect(renderDocument("certificado", { ...ctx, company: undefined })).toContain("EL IMPERIO\nNIT:");
  });

  // Quirk kept on purpose: the legacy seeds had categories this switch never knew.
  it.each(["disciplinario", "retiro", "novedad", "otros", "general"])("falls back to the default text for the category %s", (category) => {
    const text = renderDocument(category, { ...ctx, extra: "" });
    expect(text).toContain("Señor(a) LUIS FERNANDO PINEDA MORENO\nC.C. 1053348102\nCargo: MOSTRADOR\n\nDocumento generado desde el sistema de Recursos Humanos.");
  });

  it("also renders vacation and permit authorizations", () => {
    expect(renderDocument("vacaciones", ctx)).toContain("AUTORIZACIÓN DE VACACIONES");
    expect(renderDocument("permiso", ctx)).toContain("Fechas y condiciones: ____________________");
    expect(renderDocument("descargos", ctx)).toContain("CITACIÓN A DILIGENCIA DE DESCARGOS");
  });
});

describe("categories", () => {
  it("labels the known, the legacy and the unknown categories", () => {
    expect(categoryLabel("contrato")).toBe("Contrato");
    expect(categoryLabel("dotacion")).toBe("Entrega de dotación");
    expect(categoryLabel("disciplinario")).toBe("Disciplinario");
    expect(categoryLabel("retiro")).toBe("Retiro");
    expect(categoryLabel("novedad")).toBe("Novedad");
    expect(categoryLabel("raro")).toBe("raro");
  });
  it("keeps the order of the selector", () => {
    expect(DOC_CATEGORIES.map((c) => c.value)).toEqual([
      "contrato", "memorando", "permiso", "liquidacion", "nomina", "dotacion", "descuento_vacaciones",
      "dias_no_laborados", "paz_y_salvo", "certificado", "descargos", "terminacion", "otros",
    ]);
  });
});

describe("docBlocks", () => {
  it("splits text from tables made of consecutive lines starting with |", () => {
    expect(docBlocks("Intro\n| Empleador | Imperio |\n| Cargo | X |\nFin")).toEqual([
      { type: "text", text: "Intro" },
      { type: "table", rows: [["Empleador", "Imperio"], ["Cargo", "X"]] },
      { type: "text", text: "Fin" },
    ]);
  });
  it("returns only text when there is no table", () => {
    expect(docBlocks("a\nb")).toEqual([{ type: "text", text: "a\nb" }]);
  });
  it("turns the signature marker into a block of its own", () => {
    expect(docBlocks("Firma:\n{FIRMA_TRABAJADOR}\nLuis")).toEqual([{ type: "text", text: "Firma:" }, { type: "signature" }, { type: "text", text: "Luis" }]);
  });
  it("weighs the label columns less than the value columns", () => {
    expect(tableColumnWeights([["a", "b"], ["c", "d", "e", "f"]])).toEqual([0.8, 1.2, 0.8, 1.2]);
  });
});

describe("draftTemplate", () => {
  it("shows the template with a blank in place of every employee or company variable", async () => {
    const { draftTemplate } = await import("./document-text");
    expect(draftTemplate("Señor(a) {NOMBRE}, cédula { CEDULA }.\n\n\n\n\nAtentamente")).toBe("Señor(a) ________, cédula ________.\n\n\nAtentamente");
  });

  it("is empty for a blank body", async () => {
    const { draftTemplate } = await import("./document-text");
    expect(draftTemplate("   ")).toBe("");
  });
});
