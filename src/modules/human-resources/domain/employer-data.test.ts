import { describe, expect, it } from "vitest";

import { LEGACY_LETTER_CITY, employerData, employerDataMissing, letterDateLine } from "./employer-data";
import type { DocumentCompany } from "./document-types";

const company: DocumentCompany = {
  id: "c1",
  name: "Comercializadora Andina SAS",
  nit: "900123456-1",
  logoPath: null,
  legalRepresentative: "ANA MARIA RUIZ",
  address: "CRA. 5 Nº 6-07",
  city: "Tunja",
};

describe("employerData", () => {
  it("reads the employer fields from the company", () => {
    expect(employerData(company)).toEqual({
      empleador: "ANA MARIA RUIZ",
      empleadorNit: "900123456-1",
      empresaNombre: "Comercializadora Andina SAS",
      direccion: "CRA. 5 Nº 6-07",
      ciudad: "Tunja",
    });
  });

  it("leaves empty what the company does not have", () => {
    expect(employerData({ ...company, nit: null, legalRepresentative: null, address: null, city: null })).toEqual({
      empleador: "",
      empleadorNit: "",
      empresaNombre: "Comercializadora Andina SAS",
      direccion: "",
      ciudad: "",
    });
  });

  it("returns everything empty without a company", () => {
    for (const none of [undefined, null]) {
      expect(employerData(none)).toEqual({ empleador: "", empleadorNit: "", empresaNombre: "", direccion: "", ciudad: "" });
    }
  });
});

describe("employerDataMissing", () => {
  const complete = { empleador: "A", direccion: "B", ciudad: "C" };

  it("is false when representative, address and city are filled", () => {
    expect(employerDataMissing(complete)).toBe(false);
  });

  it("is true when any of them is blank", () => {
    for (const key of ["empleador", "direccion", "ciudad"] as const) {
      expect(employerDataMissing({ ...complete, [key]: "  " })).toBe(true);
    }
  });

  it("does not warn about the city of a legacy input that has none stored", () => {
    expect(employerDataMissing({ empleador: "A", direccion: "B" })).toBe(false);
  });
});

describe("letterDateLine", () => {
  it("writes the city before the date", () => {
    expect(letterDateLine("Tunja", "2 de octubre de 2026")).toBe("Tunja, 2 de octubre de 2026");
  });

  it("prints only the date when the city is empty, with no dangling comma", () => {
    expect(letterDateLine("", "2 de octubre de 2026")).toBe("2 de octubre de 2026");
    expect(letterDateLine("   ", "2 de octubre de 2026")).toBe("2 de octubre de 2026");
  });

  it("uses the city the letters had before it was configurable when none was stored", () => {
    expect(LEGACY_LETTER_CITY).toBe("Chiquinquirá");
    expect(letterDateLine(undefined, "2 de octubre de 2026")).toBe("Chiquinquirá, 2 de octubre de 2026");
  });
});
