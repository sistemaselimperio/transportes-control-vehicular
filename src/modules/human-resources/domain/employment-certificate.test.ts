import { describe, expect, it } from "vitest";
import { docBlocks } from "./document-text";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import { employmentCertificateBody, employmentCertificateDefaults, employmentCertificateText, isEmploymentCertificate, validateEmploymentCertificate } from "./employment-certificate";

const employee = { fullName: "Luis Pineda", idType: "cc", cedula: "1053348102", idIssuePlace: "Tunja", companyId: "c1", position: "CONDUCTOR", contractType: "fijo", hireDate: "2024-03-15", exitDate: null } as DocumentEmployee;
const company: DocumentCompany = { id: "c1", name: "Transportes Andinos SAS", nit: "900123456-1", logoPath: null, legalRepresentative: "Ana Rojas", address: null, city: "Chiquinquirá" };
const filled = () => ({ ...employmentCertificateDefaults(employee, company), fecha: "2026-12-23" });

describe("isEmploymentCertificate", () => {
  it("recognizes the certificate by its name only", () => {
    expect(isEmploymentCertificate({ name: "Certificado laboral" })).toBe(true);
    expect(isEmploymentCertificate({ name: "Certificación laboral" })).toBe(true);
    expect(isEmploymentCertificate({ name: "Certificado de ingresos" })).toBe(false);
  });
});

describe("employmentCertificateBody", () => {
  it("says that a current employee works there, with their own kind of contract", () => {
    const text = employmentCertificateBody(filled());
    expect(text).toContain("Transportes Andinos SAS, con NIT 900123456-1, certifica que LUIS PINEDA, identificado/a con cédula de ciudadanía No. 1053348102 de Tunja, labora en nuestra empresa mediante contrato de trabajo a término fijo, desde el 15 de marzo de 2024, en el cargo de CONDUCTOR.");
    expect(text).not.toContain("hasta el");
  });
  it("says that someone who left worked there until that day", () => {
    const text = employmentCertificateBody({ ...filled(), fechaSalida: "2026-11-30" });
    expect(text).toContain("laboró en nuestra empresa");
    expect(text).toContain("desde el 15 de marzo de 2024 hasta el 30 de noviembre de 2026,");
  });
  it("names the PPT of who has one", () => {
    expect(employmentCertificateBody(employmentCertificateDefaults({ ...employee, idType: "ppt" }, company))).toContain("Permiso por Protección Temporal (PPT) No. 1053348102");
  });
  it("is signed by the representative, never with the ID of the worker", () => {
    const blocks = docBlocks(employmentCertificateBody(filled())).map((b) => b.type);
    expect(blocks).toContain("employer-signature");
    expect(blocks).not.toContain("signature");
    expect(employmentCertificateText(filled()).endsWith("______________________\nAna Rojas\nTransportes Andinos SAS\nNIT: 900123456-1")).toBe(true);
    expect(employmentCertificateText({ ...filled(), representanteCedula: "7000111" })).toContain("Ana Rojas\nC.C. 7000111\n");
  });
});

describe("validateEmploymentCertificate", () => {
  it("accepts what the employee and the company fill", () => {
    expect(validateEmploymentCertificate(filled())).toBeNull();
  });
  it("asks for what is missing and refuses dates in the wrong order", () => {
    expect(validateEmploymentCertificate({ ...filled(), representante: "" })).toBe("Escribe quién firma por la empresa.");
    expect(validateEmploymentCertificate({ ...filled(), fechaIngreso: "" })).toBe("Indica la fecha de ingreso.");
    expect(validateEmploymentCertificate({ ...filled(), fechaSalida: "2024-01-01" })).toBe("La fecha de salida es anterior a la de ingreso.");
  });
});
