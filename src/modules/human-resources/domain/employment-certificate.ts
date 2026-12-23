/** Certificado laboral: lo expide y lo firma la empresa; el trabajador no firma. */
import { blank, longDate } from "./contract-notice";
import { todayISO } from "./document-dates";
import { EMPLOYER_SIGNATURE_MARKER } from "./document-text";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import type { Gender } from "./employee";
import { employerData } from "./employer-data";
import { gendered } from "./gendered";

export interface EmploymentCertificateInput {
  /** ISO: fecha de expedición. */
  fecha: string;
  ciudad: string;
  /** Empresa cuyo logo lleva el certificado; por defecto la del empleado. */
  empresaId: string | null;
  empresaNombre: string;
  empresaNit: string;
  representante: string;
  /** Cédula del representante; no está registrada en la app y es opcional. */
  representanteCedula: string;
  nombre: string;
  /** Para "Señor/Señora"; ausente en los documentos anteriores al dato. */
  genero?: Gender | null;
  /** "cédula de ciudadanía" o "Permiso por Protección Temporal (PPT)". */
  tipoDocumento: string;
  cedula: string;
  cedulaLugar: string;
  cargo: string;
  /** "fijo" o "indefinido". */
  tipoContrato: string;
  fechaIngreso: string;
  /** Vacía mientras el empleado sigue en la empresa. */
  fechaSalida: string;
}

export function isEmploymentCertificate(t: { category?: string | null; name?: string | null }): boolean {
  return /certifica(do|ci[oó]n)\s+laboral/i.test(t.name ?? "");
}

/** Everything comes from the employee and their company; it stays editable in the form. */
export function employmentCertificateDefaults(employee: DocumentEmployee, company?: DocumentCompany | null): EmploymentCertificateInput {
  const employer = employerData(company);
  return {
    fecha: todayISO(),
    ciudad: employer.ciudad,
    empresaId: employee.companyId,
    empresaNombre: employer.empresaNombre,
    empresaNit: employer.empleadorNit,
    representante: employer.empleador,
    representanteCedula: "",
    nombre: employee.fullName,
    genero: employee.gender ?? null,
    tipoDocumento: employee.idType === "ppt" ? "Permiso por Protección Temporal (PPT)" : "cédula de ciudadanía",
    cedula: employee.cedula,
    cedulaLugar: employee.idIssuePlace ?? "",
    cargo: employee.position,
    tipoContrato: employee.contractType ?? "",
    fechaIngreso: employee.hireDate ?? "",
    fechaSalida: employee.exitDate ?? "",
  };
}

const REQUIRED: ReadonlyArray<[Exclude<keyof EmploymentCertificateInput, "empresaId" | "genero">, string]> = [
  ["nombre", "Escribe el nombre del trabajador."],
  ["cedula", "Escribe el número de documento del trabajador."],
  ["cargo", "Escribe el cargo."],
  ["tipoContrato", "Elige el tipo de contrato."],
  ["fechaIngreso", "Indica la fecha de ingreso."],
  ["empresaNombre", "Escribe el nombre de la empresa."],
  ["empresaNit", "Escribe el NIT de la empresa."],
  ["representante", "Escribe quién firma por la empresa."],
  ["ciudad", "Escribe la ciudad."],
  ["fecha", "Indica la fecha del certificado."],
];

export function validateEmploymentCertificate(i: EmploymentCertificateInput): string | null {
  const missing = REQUIRED.find(([key]) => !i[key].trim());
  if (missing) return missing[1];
  if (i.fechaSalida && i.fechaSalida < i.fechaIngreso) return "La fecha de salida es anterior a la de ingreso.";
  return null;
}

/** The whole certificate, with the marker where the company signs by hand. */
export function employmentCertificateBody(i: EmploymentCertificateInput): string {
  const place = i.cedulaLugar.trim() ? ` de ${i.cedulaLugar.trim()}` : "";
  // Someone who already left "laboró … hasta"; the others "labora … desde".
  const verb = i.fechaSalida ? "laboró" : "labora";
  const until = i.fechaSalida ? ` hasta el ${longDate(i.fechaSalida)}` : "";
  return [
    `${blank(i.ciudad)}, ${longDate(i.fecha)}`,
    "",
    "",
    "CERTIFICACIÓN LABORAL",
    "",
    "",
    `${blank(i.empresaNombre)}, con NIT ${blank(i.empresaNit)}, certifica que ${blank(i.nombre.toUpperCase())}, ${gendered(i.genero, "identificado", "identificada", "identificado/a")} con ${i.tipoDocumento} No. ${blank(i.cedula)}${place}, ${verb} en nuestra empresa mediante contrato de trabajo a término ${blank(i.tipoContrato)}, desde el ${longDate(i.fechaIngreso)}${until}, en el cargo de ${blank(i.cargo)}.`,
    "",
    `La presente certificación se expide a solicitud ${gendered(i.genero, "del interesado", "de la interesada", "del interesado/a")} en ${blank(i.ciudad)}, el ${longDate(i.fecha)}, con destino a quien interese.`,
    "",
    "Atentamente,",
    "",
    EMPLOYER_SIGNATURE_MARKER,
    blank(i.representante),
    ...(i.representanteCedula.trim() ? [`C.C. ${i.representanteCedula.trim()}`] : []),
    blank(i.empresaNombre),
    `NIT: ${blank(i.empresaNit)}`,
  ].join("\n");
}

/** The certificate as the history keeps it: a plain line where the company signs. */
export function employmentCertificateText(i: EmploymentCertificateInput): string {
  return employmentCertificateBody(i).replace(EMPLOYER_SIGNATURE_MARKER, "______________________");
}
