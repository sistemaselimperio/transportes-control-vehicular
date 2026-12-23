import { describe, expect, it } from "vitest";
import { shareData } from "./document-kinds";
import { docBlocks } from "./document-text";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import { driverContractBody, driverContractClosing, driverContractDefaults, driverContractText, isDriverContract, validateDriverContract } from "./driver-contract";

const employee = {
  fullName: "Luis Pineda", cedula: "1053348102", companyId: "c1", position: "CONDUCTOR", hireDate: "2026-02-01", municipality: "Chiquinquirá", workLocation: "Bodega principal",
  address: "Calle 1 # 2-3", idIssuePlace: "Tunja", bankName: "Bancolombia", bankAccountType: "ahorros", bankAccountNumber: "111222333",
} as DocumentEmployee;
const company: DocumentCompany = { id: "c1", name: "Transportes Andinos SAS", nit: "900123456-1", logoPath: null, legalRepresentative: null, address: null, city: "Chiquinquirá" };
const filled = () => driverContractDefaults(employee, company);

describe("isDriverContract", () => {
  it("recognizes only the drivers contract", () => {
    expect(isDriverContract({ name: "Contrato a término indefinido - conductores" })).toBe(true);
    expect(isDriverContract({ name: "Contrato de trabajo general" })).toBe(false);
    expect(isDriverContract({ name: "Preaviso modificación contrato contractual" })).toBe(false);
  });
});

describe("driverContractDefaults and validation", () => {
  it("fills a complete contract from the employee", () => {
    expect(filled()).toMatchObject({ fechaInicio: "2026-02-01", cedulaLugar: "Tunja", direccion: "Calle 1 # 2-3", cuenta: "111222333", banco: "Bancolombia", cargo: "CONDUCTOR" });
    expect(validateDriverContract(filled())).toBeNull();
  });
  it("does not issue it with a missing piece", () => {
    expect(validateDriverContract({ ...filled(), cuenta: "" })).toBe("Escribe el número de la cuenta donde se paga el salario.");
    expect(validateDriverContract({ ...filled(), direccion: " " })).toBe("Escribe la dirección del trabajador.");
    expect(validateDriverContract({ ...filled(), fechaInicio: "" })).toBe("Indica la fecha de inicio del contrato.");
  });
});

describe("driverContractBody", () => {
  it("pays to the account of the employee and to no other", () => {
    const text = driverContractBody(filled());
    expect(text).toContain("a la cuenta de ahorros N.º 111222333 del banco Bancolombia.");
    expect(text.match(/\d{9,}/g)?.every((n) => ["111222333", "1053348102", "900123456"].includes(n))).toBe(true);
  });
  it("has the eighteen clauses and no variable left to fill", () => {
    const text = driverContractBody(filled());
    for (const start of ["PRIMERA:", "SEGUNDA:", "TERCERO:", "CUARTA.", "QUINTA:", "SEXTA:", "SEPTIMA:", "OCTAVA:", "NOVENA:", "DECIMA:", "DECIMA PRIMERA", "DECIMA SEGUNDA.", "DECIMA TERCERA.", "DÉCIMA CUARTA.", "DÉCIMA QUINTA.", "DÉCIMA SEXTA:", "DECIMA SEPTIMA:", "DECIMA OCTAVA."]) {
      expect(text.split("\n").some((l) => l.startsWith(start)), start).toBe(true);
    }
    expect(driverContractText(filled())).not.toMatch(/[{}]/);
  });
  it("signs the employer first and then the worker, each with their own number", () => {
    const types = docBlocks(driverContractBody(filled())).map((b) => b.type);
    expect(types.filter((t) => t.endsWith("signature"))).toEqual(["employer-signature", "signature"]);
    expect(driverContractText(filled()).endsWith("EL TRABAJADOR: LUIS PINEDA\n______________________\nC.C. 1053348102")).toBe(true);
    expect(driverContractBody(filled()).split("\n")).toContain(driverContractClosing(filled()));
  });
});

describe("a shared contract", () => {
  it("keeps the text it was sent with", () => {
    expect(shareData("contrato_conductor", filled())).toEqual({ input: filled(), texto: driverContractBody(filled()) });
  });
});
