/**
 * The employer data the letters of the special documents print (who the letter is addressed to, its NIT, address
 * and the city of the date line). It comes from the company of the employee; nothing is hardcoded.
 */
import type { DocumentCompany } from "./document-types";

/** The city every letter printed before it was configurable per company; used only for letters stored without one. */
export const LEGACY_LETTER_CITY = "Chiquinquirá";

export interface EmployerData {
  empleador: string;
  empleadorNit: string;
  empresaNombre: string;
  direccion: string;
  ciudad: string;
}

/** The employer fields of a company; empty where the company has no value (or there is no company). */
export function employerData(company: DocumentCompany | null | undefined): EmployerData {
  return {
    empleador: company?.legalRepresentative ?? "",
    empleadorNit: company?.nit ?? "",
    empresaNombre: company?.name ?? "",
    direccion: company?.address ?? "",
    ciudad: company?.city ?? "",
  };
}

/** True when the representative, the address or the city is blank. A missing `ciudad` (legacy letter) is not blank. */
export function employerDataMissing(i: { empleador: string; direccion?: string; ciudad?: string }): boolean {
  const blank = (v: string | undefined) => v !== undefined && !v.trim();
  return blank(i.empleador) || blank(i.direccion) || blank(i.ciudad);
}

/** The notice of the forms when the employer data is not complete. */
export const EMPLOYER_DATA_NOTICE =
  "La empresa no tiene completos sus datos de empleador (representante legal, dirección o ciudad). Complétalos aquí o en Configuración.";

/** "Tunja, 2 de octubre de 2026"; just the date when there is no city. `undefined` = a legacy letter. */
export function letterDateLine(ciudad: string | undefined, dateText: string): string {
  const city = (ciudad ?? LEGACY_LETTER_CITY).trim();
  return city ? `${city}, ${dateText}` : dateText;
}
