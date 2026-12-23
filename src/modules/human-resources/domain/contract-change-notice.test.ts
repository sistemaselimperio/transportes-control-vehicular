import { describe, expect, it } from "vitest";
import { contractChangeBody, contractChangeText, isContractChange } from "./contract-change-notice";
import { contractNoticeDefaults, validateContractNotice } from "./contract-notice";
import { docBlocks } from "./document-text";
import type { DocumentCompany, DocumentEmployee } from "./document-types";

const employee = { fullName: "Luis Pineda", cedula: "1053348102", companyId: "c1", municipality: "Chiquinquirá", contractEndDate: "2026-12-31" } as DocumentEmployee;
const company: DocumentCompany = { id: "c1", name: "Comercializadora Andina SAS", nit: "900123456-1", logoPath: null, legalRepresentative: "ANA RUIZ", address: null, city: "Tunja" };
const filled = () => ({ ...contractNoticeDefaults(employee, company), fecha: "2026-11-20" });

describe("isContractChange", () => {
  it("recognizes the notice by its name and leaves the other notices and contracts alone", () => {
    expect(isContractChange({ name: "Preaviso modificación contrato contractual" })).toBe(true);
    expect(isContractChange({ name: "Preaviso de modificacion de contrato" })).toBe(true);
    expect(isContractChange({ name: "Preaviso de terminación" })).toBe(false);
    expect(isContractChange({ name: "Contrato a término indefinido - conductores" })).toBe(false);
  });
});

describe("contractNoticeDefaults", () => {
  it("fills the employee, the company and the end of the contract", () => {
    expect(filled()).toEqual({
      fecha: "2026-11-20", ciudad: "Tunja", empresaId: "c1", empresaNombre: "Comercializadora Andina SAS", empresaNit: "900123456-1",
      nombre: "Luis Pineda", cedula: "1053348102", fechaVencimiento: "2026-12-31",
    });
  });
  it("takes the city of the employee when the company has none, and leaves the unknown empty", () => {
    expect(contractNoticeDefaults(employee, { ...company, city: null }).ciudad).toBe("Chiquinquirá");
    expect(contractNoticeDefaults({ ...employee, contractEndDate: null, companyId: null }, undefined)).toMatchObject({ empresaId: null, empresaNombre: "", empresaNit: "", fechaVencimiento: "" });
  });
});

describe("validateContractNotice", () => {
  it("accepts a complete notice", () => {
    expect(validateContractNotice(filled())).toBeNull();
  });
  it.each([
    ["nombre", "Escribe el nombre del trabajador."],
    ["cedula", "Escribe la cédula del trabajador."],
    ["empresaNombre", "Escribe el nombre de la empresa."],
    ["empresaNit", "Escribe el NIT de la empresa."],
    ["fecha", "Indica la fecha de la carta."],
    ["fechaVencimiento", "Indica la fecha en que vence el contrato."],
  ] as const)("requires %s", (key, message) => {
    expect(validateContractNotice({ ...filled(), [key]: " " })).toBe(message);
  });
});

describe("contractChangeBody", () => {
  it("states the end of the contract, not the day of the letter", () => {
    const text = contractChangeBody(filled());
    expect(text).toContain("Tunja, 20 de noviembre de 2026");
    expect(text).toContain("el día 31 de diciembre de 2026 vence el contrato de trabajo a término fijo celebrado entre usted y Comercializadora Andina SAS identificado/a con NIT: 900123456-1.");
    expect(text).toContain("Yo, LUIS PINEDA identificado/a con cédula de ciudadanía No. 1053348102 manifiesto que sí estoy de acuerdo con la modificación de mi contrato laboral a término indefinido");
  });
  it("has one place to sign, and the text of the history shows it as a line", () => {
    expect(docBlocks(contractChangeBody(filled())).filter((b) => b.type === "signature")).toHaveLength(1);
    expect(contractChangeText(filled())).toContain("\n______________________\nC.C. 1053348102");
    expect(contractChangeText(filled()).endsWith("C.C. 1053348102")).toBe(true);
    expect(contractChangeText(filled())).not.toContain("{");
  });
  it("shows blanks for the missing data", () => {
    expect(contractChangeBody({ ...filled(), fechaVencimiento: "", ciudad: "" })).toContain("el día ____________________ vence");
  });
});
