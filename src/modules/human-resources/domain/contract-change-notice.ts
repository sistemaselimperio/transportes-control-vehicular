/** Preaviso de modificación de contrato: de término fijo a término indefinido, con la aceptación del trabajador. */
import { MONTHS_LONG, todayISO } from "./document-dates";
import { SIGNATURE_MARKER } from "./document-text";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import { employerData, letterDateLine } from "./employer-data";

export interface ContractChangeInput {
  /** ISO: fecha de la carta. */
  fecha: string;
  ciudad: string;
  /** Empresa cuyo logo lleva la carta; por defecto la del empleado. */
  empresaId: string | null;
  empresaNombre: string;
  empresaNit: string;
  nombre: string;
  cedula: string;
  /** ISO: día en que vence el contrato a término fijo. */
  fechaVencimiento: string;
}

export function isContractChange(t: { category?: string | null; name?: string | null }): boolean {
  return /preaviso.*modificaci[oó]n/i.test(t.name ?? "");
}

/** Everything comes from the employee and their company; it stays editable in the form. */
export function contractChangeDefaults(employee: DocumentEmployee, company?: DocumentCompany | null): ContractChangeInput {
  const employer = employerData(company);
  return {
    fecha: todayISO(),
    ciudad: employer.ciudad || (employee.municipality ?? ""),
    empresaId: employee.companyId,
    empresaNombre: employer.empresaNombre,
    empresaNit: employer.empleadorNit,
    nombre: employee.fullName,
    cedula: employee.cedula,
    fechaVencimiento: employee.contractEndDate ?? "",
  };
}

export function validateContractChange(i: ContractChangeInput): string | null {
  if (!i.nombre.trim()) return "Escribe el nombre del trabajador.";
  if (!i.cedula.trim()) return "Escribe la cédula del trabajador.";
  if (!i.empresaNombre.trim()) return "Escribe el nombre de la empresa.";
  if (!i.empresaNit.trim()) return "Escribe el NIT de la empresa.";
  if (!i.fecha.trim()) return "Indica la fecha de la carta.";
  if (!i.fechaVencimiento.trim()) return "Indica la fecha en que vence el contrato.";
  return null;
}

/** Where the acceptance starts: the signature never goes to another page without it. */
export const ACCEPTANCE_HEADING = "Recibido y aceptado:";

const BLANK_LINE = "____________________";
const blank = (v: string) => v.trim() || BLANK_LINE;

/** "31 de diciembre de 2026", or a blank to fill. */
function longDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  const month = MONTHS_LONG[Number(m) - 1];
  return y && d && month ? `${Number(d)} de ${month.toLowerCase()} de ${y}` : BLANK_LINE;
}

/** The whole letter, with the marker where the worker signs. */
export function contractChangeBody(i: ContractChangeInput): string {
  const nombre = blank(i.nombre.toUpperCase());
  const empresa = blank(i.empresaNombre);
  return [
    letterDateLine(i.ciudad, longDate(i.fecha)),
    "",
    "Señor(a)",
    nombre,
    `C.C. ${blank(i.cedula)}`,
    "",
    "Asunto: Notificación de modificación de modalidad contractual",
    "",
    "Cordial saludo:",
    "",
    `Por medio de la presente, nos permitimos informarle que el día ${longDate(i.fechaVencimiento)} vence el contrato de trabajo a término fijo celebrado entre usted y ${empresa} identificad@ con NIT: ${blank(i.empresaNit)}.`,
    "",
    "En virtud de lo dispuesto en el artículo 46 del Código Sustantivo del Trabajo y considerando la continuidad, necesidad permanente de su cargo y buen desempeño, la empresa ha decidido modificar la modalidad del contrato actual, pasando de término fijo a término indefinido, con el fin de fortalecer la estabilidad laboral y la permanencia de su vínculo con la organización.",
    "",
    "La presente modificación no implica cambios en la naturaleza de sus funciones, salario, ni demás condiciones actuales, salvo la duración del contrato, que en adelante será indefinida.",
    "",
    "Agradecemos nos informe a su recepción, si está de acuerdo con dicha modificación para proceder con la formalización correspondiente.",
    "",
    "Sin otro particular, agradecemos su atención y quedamos atentos a su respuesta.",
    "",
    "Atentamente,",
    "",
    "",
    empresa,
    `NIT: ${blank(i.empresaNit)}`,
    "",
    ACCEPTANCE_HEADING,
    "",
    `Yo, ${nombre} identificad@ con cédula de ciudadanía No. ${blank(i.cedula)} manifiesto que sí estoy de acuerdo con la modificación de mi contrato laboral a término indefinido, según lo indicado en la presente comunicación.`,
    "",
    SIGNATURE_MARKER,
    nombre,
    `C.C. ${blank(i.cedula)}`,
    "Trabajador",
  ].join("\n");
}

/** The letter as the history keeps it: a plain line where the worker signs. */
export function contractChangeText(i: ContractChangeInput): string {
  return contractChangeBody(i).replace(SIGNATURE_MARKER, "______________________");
}
