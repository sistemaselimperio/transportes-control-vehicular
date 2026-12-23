import { describe, expect, it } from "vitest";
import { docBlocks } from "./document-text";
import { isTerminationNotice, shortNoticeDays, terminationBody, terminationText } from "./termination-notice";

const input = { fecha: "2026-11-20", ciudad: "Tunja", empresaId: "c1", empresaNombre: "Comercializadora Andina SAS", empresaNit: "900123456-1", nombre: "Luis Pineda", cedula: "1053348102", fechaVencimiento: "2026-12-31" };

describe("isTerminationNotice", () => {
  it("recognizes the notice by its name only", () => {
    expect(isTerminationNotice({ name: "Preaviso de terminación", category: "retiro" })).toBe(true);
    expect(isTerminationNotice({ name: "Preaviso terminacion" })).toBe(true);
    expect(isTerminationNotice({ name: "Preaviso modificación contrato contractual" })).toBe(false);
    expect(isTerminationNotice({ name: "Carta de terminación" })).toBe(false);
  });
});

describe("shortNoticeDays", () => {
  it("is null with thirty days or more, or without a date", () => {
    expect(shortNoticeDays(input)).toBeNull();
    expect(shortNoticeDays({ fecha: "2026-12-01", fechaVencimiento: "2026-12-31" })).toBeNull();
    expect(shortNoticeDays({ fecha: "2026-12-01", fechaVencimiento: "" })).toBeNull();
  });
  it("counts the days left when they are not enough, also past the end", () => {
    expect(shortNoticeDays({ fecha: "2026-12-02", fechaVencimiento: "2026-12-31" })).toBe(29);
    expect(shortNoticeDays({ fecha: "2027-01-02", fechaVencimiento: "2026-12-31" })).toBe(-2);
  });
});

describe("terminationBody", () => {
  it("ends the contract on its own date, not on the day of the letter", () => {
    const text = terminationBody(input);
    expect(text).toContain("Tunja, 20 de noviembre de 2026");
    expect(text).toContain("la relación laboral finalizará el 31 de diciembre de 2026.");
    expect(text).toContain("Comercializadora Andina SAS\nNIT: 900123456-1\n\nRecibido:");
  });
  it("only asks for the receipt, with a blank date until it is signed", () => {
    expect(docBlocks(terminationBody(input)).filter((b) => b.type === "signature")).toHaveLength(1);
    expect(terminationBody(input)).not.toMatch(/acept|de acuerdo/i);
    expect(terminationBody(input).endsWith("C.C. 1053348102\nFecha de recibido: ____________________")).toBe(true);
    expect(terminationBody(input, "2026-11-21").endsWith("Fecha de recibido: 21 de noviembre de 2026")).toBe(true);
    expect(terminationText(input)).toContain("______________________\nC.C. 1053348102");
  });
});
