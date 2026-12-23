/** What the two notices about a fixed-term contract share: their data, how it is filled and validated, and the dates. */
import { MONTHS_LONG, todayISO } from "./document-dates";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import type { Gender } from "./employee";
import { employerData } from "./employer-data";

export interface ContractNoticeInput {
  /** ISO: fecha de la carta. */
  fecha: string;
  ciudad: string;
  /** Empresa cuyo logo lleva la carta; por defecto la del empleado. */
  empresaId: string | null;
  empresaNombre: string;
  empresaNit: string;
  nombre: string;
  /** Para "Señor/Señora"; ausente en los documentos anteriores al dato. */
  genero?: Gender | null;
  cedula: string;
  /** ISO: día en que vence el contrato a término fijo. */
  fechaVencimiento: string;
}

/** Everything comes from the employee and their company; it stays editable in the form. */
export function contractNoticeDefaults(employee: DocumentEmployee, company?: DocumentCompany | null): ContractNoticeInput {
  const employer = employerData(company);
  return {
    fecha: todayISO(),
    ciudad: employer.ciudad || (employee.municipality ?? ""),
    empresaId: employee.companyId,
    empresaNombre: employer.empresaNombre,
    empresaNit: employer.empleadorNit,
    nombre: employee.fullName,
    genero: employee.gender ?? null,
    cedula: employee.cedula,
    fechaVencimiento: employee.contractEndDate ?? "",
  };
}

export function validateContractNotice(i: ContractNoticeInput): string | null {
  if (!i.nombre.trim()) return "Escribe el nombre del trabajador.";
  if (!i.cedula.trim()) return "Escribe la cédula del trabajador.";
  if (!i.empresaNombre.trim()) return "Escribe el nombre de la empresa.";
  if (!i.empresaNit.trim()) return "Escribe el NIT de la empresa.";
  if (!i.fecha.trim()) return "Indica la fecha de la carta.";
  if (!i.fechaVencimiento.trim()) return "Indica la fecha en que vence el contrato.";
  return null;
}

const BLANK_LINE = "____________________";
export const blank = (v: string) => v.trim() || BLANK_LINE;

/** "31 de diciembre de 2026", or a blank to fill. */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  const month = MONTHS_LONG[Number(m) - 1];
  return y && d && month ? `${Number(d)} de ${month.toLowerCase()} de ${y}` : BLANK_LINE;
}
