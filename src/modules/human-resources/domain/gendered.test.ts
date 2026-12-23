import { describe, expect, it } from "vitest";
import { contractChangeBody } from "./contract-change-notice";
import { contractNoticeDefaults } from "./contract-notice";
import type { DocumentEmployee } from "./document-types";
import { driverContractBody, driverContractDefaults } from "./driver-contract";
import { employmentCertificateBody, employmentCertificateDefaults } from "./employment-certificate";
import { terminationBody } from "./termination-notice";

const worker = (gender: DocumentEmployee["gender"]) => ({ fullName: "Luz Pineda", cedula: "1053348102", companyId: null, position: "CONDUCTOR", hireDate: "2024-03-15", gender }) as DocumentEmployee;
const texts = (gender: DocumentEmployee["gender"]) => ({
  modification: contractChangeBody(contractNoticeDefaults(worker(gender))),
  termination: terminationBody(contractNoticeDefaults(worker(gender))),
  contract: driverContractBody(driverContractDefaults(worker(gender))),
  certificate: employmentCertificateBody(employmentCertificateDefaults(worker(gender))),
});

describe("the documents of a woman and a man", () => {
  it("speak of a woman", () => {
    const t = texts("mujer");
    expect(t.modification).toContain("\nSeñora\n");
    expect(t.modification).toContain("Yo, LUZ PINEDA identificada con cédula");
    expect(t.termination).toContain("\nSeñora\n");
    expect(t.contract).toContain("de otra parte la señora LUZ PINEDA");
    expect(t.certificate).toContain("LUZ PINEDA, identificada con");
    expect(t.certificate).toContain("a solicitud de la interesada en");
  });
  it("speak of a man", () => {
    const t = texts("hombre");
    expect(t.modification).toContain("\nSeñor\n");
    expect(t.modification).toContain("Yo, LUZ PINEDA identificado con cédula");
    expect(t.termination).toContain("\nSeñor\n");
    expect(t.contract).toContain("de otra parte el señor LUZ PINEDA");
    expect(t.certificate).toContain("a solicitud del interesado en");
  });
  it.each(["hombre", "mujer"] as const)("leave no o/a for a registered %s", (gender) => {
    for (const text of Object.values(texts(gender))) expect(text).not.toMatch(/o\/a|r\/a|\(a\)|el\/la/);
  });
  it("keep both forms when it is not registered", () => {
    const t = texts(null);
    expect(t.termination).toContain("Señor(a)");
    expect(t.contract).toContain("el/la señor/a");
    expect(t.certificate).toContain("identificado/a");
    const older = contractNoticeDefaults(worker("mujer"));
    delete older.genero;
    expect(terminationBody(older)).toContain("Señor(a)");
  });
});
