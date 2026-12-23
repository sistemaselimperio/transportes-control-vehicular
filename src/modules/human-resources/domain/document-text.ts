/**
 * The text of the documents: the built-in bodies by category, the template variables and the
 * "| a | b |" tables. Ported as the legacy app wrote it, quirks included (see the tests).
 */
import { ID_TYPE_LABELS } from "./employee";
import { fmtDate, monthLong, todayISO } from "./document-dates";
import type { DocumentCompany, DocumentEmployee } from "./document-types";

export interface DocContext {
  employee: DocumentEmployee;
  company: DocumentCompany | undefined;
  extra: string;
}

const HEADER = (company: string) => `${company.toUpperCase()}\nNIT: ____________________\nDepartamento de Recursos Humanos\n\n`;

const FOOTER = `\n\nCordialmente,\n\n\n____________________________\nRecursos Humanos\n${""}`;

function base(ctx: DocContext) {
  const company = ctx.company?.name ?? "El Imperio";
  return {
    company,
    header: HEADER(company),
    fecha: fmtDate(todayISO()),
    nombre: ctx.employee.fullName,
    cedula: ctx.employee.cedula,
    cargo: ctx.employee.position,
    ingreso: fmtDate(ctx.employee.hireDate),
  };
}

/** The body of a document by template category. A category it does not know gets the default text. */
export function renderDocument(category: string, ctx: DocContext): string {
  const b = base(ctx);
  const intro = `${b.header}${b.fecha}\n\n`;
  const who = `Señor(a) ${b.nombre}\nC.C. ${b.cedula}\nCargo: ${b.cargo}\n\n`;
  const extra = ctx.extra.trim() ? `\n\nObservaciones: ${ctx.extra.trim()}` : "";

  switch (category) {
    case "certificado":
      return `${intro}CERTIFICACIÓN LABORAL\n\nLa empresa ${b.company} certifica que ${b.nombre}, identificado(a) con cédula de ciudadanía ${b.cedula}, labora en esta compañía desde el ${b.ingreso} desempeñando el cargo de ${b.cargo}.\n\nLa presente certificación se expide a solicitud del interesado.${extra}${FOOTER}`;
    case "contrato":
      return `${intro}CONTRATO DE TRABAJO\n\nEntre ${b.company}, en adelante EL EMPLEADOR, y ${b.nombre}, C.C. ${b.cedula}, en adelante EL TRABAJADOR, se celebra el presente contrato de trabajo para desempeñar el cargo de ${b.cargo} a partir del ${b.ingreso}.\n\nCLÁUSULAS:\n1. Objeto y funciones del cargo.\n2. Jornada de trabajo: ${ctx.employee.workSchedule ?? "según asignación"}.\n3. Lugar de trabajo: ${ctx.employee.workLocation ?? "según asignación"}.\n4. Salario y forma de pago quincenal.\n5. Duración del contrato: ${ctx.employee.contractEndDate ? `hasta el ${fmtDate(ctx.employee.contractEndDate)}` : "término indefinido"}.${extra}\n\nEn constancia se firma:\n\n\n____________________         ____________________\nEL EMPLEADOR                 EL TRABAJADOR`;
    case "memorando":
      return `${intro}MEMORANDO\n\n${who}Por medio del presente se le hace un llamado de atención por los hechos descritos a continuación:\n\n${ctx.extra.trim() || "____________________________________________"}\n\nSe le recuerda la obligación de cumplir con el reglamento interno de trabajo.${FOOTER}`;
    case "descargos":
      return `${intro}CITACIÓN A DILIGENCIA DE DESCARGOS\n\n${who}Se le cita a diligencia de descargos con el fin de que exponga sus explicaciones respecto de los hechos siguientes:\n\n${ctx.extra.trim() || "____________________________________________"}\n\nPuede asistir acompañado de dos compañeros de trabajo.${FOOTER}`;
    case "terminacion":
      return `${intro}CARTA DE TERMINACIÓN DE CONTRATO\n\n${who}Le informamos que su contrato de trabajo con ${b.company} termina el ${fmtDate(ctx.employee.exitDate ?? ctx.employee.contractEndDate ?? todayISO())}.\n\nSe procederá con la liquidación de las prestaciones sociales a que tenga derecho.${extra}${FOOTER}`;
    case "vacaciones":
      return `${intro}AUTORIZACIÓN DE VACACIONES\n\n${who}Se autoriza el disfrute de vacaciones según lo acordado.\n\n${ctx.extra.trim() || "Periodo autorizado: ____________________"}${FOOTER}`;
    case "permiso":
      return `${intro}AUTORIZACIÓN DE PERMISO\n\n${who}Se autoriza el permiso solicitado en los siguientes términos:\n\n${ctx.extra.trim() || "Fechas y condiciones: ____________________"}${FOOTER}`;
    default:
      return `${intro}${who}${ctx.extra.trim() || "Documento generado desde el sistema de Recursos Humanos."}${FOOTER}`;
  }
}

/* ------------------------------------------------- templates with variables */

/** Where the worker signs in the text of a document with a form: alone on its line. */
export const SIGNATURE_MARKER = "{FIRMA_TRABAJADOR}";
/** Where the employer signs by hand; a signing link never fills it. */
export const EMPLOYER_SIGNATURE_MARKER = "{FIRMA_EMPLEADOR}";

export interface DocVariable {
  key: string;
  label: string;
  group: string;
}

export const DOC_VARIABLES: DocVariable[] = [
  { key: "NOMBRE", label: "Nombre del empleado", group: "Datos personales" },
  { key: "APELLIDOS", label: "Apellidos", group: "Datos personales" },
  { key: "NOMBRE_COMPLETO", label: "Nombre completo", group: "Datos personales" },
  { key: "CEDULA", label: "Cédula", group: "Datos personales" },
  { key: "TIPO_DOCUMENTO", label: "Tipo de documento", group: "Datos personales" },
  { key: "CELULAR", label: "Celular", group: "Datos personales" },
  { key: "TELEFONO", label: "Teléfono fijo", group: "Datos personales" },
  { key: "EMAIL", label: "Correo", group: "Datos personales" },
  { key: "CARGO", label: "Cargo", group: "Datos personales" },
  { key: "EMPRESA", label: "Empresa", group: "Datos laborales" },
  { key: "NIT", label: "NIT de la empresa", group: "Datos laborales" },
  { key: "LUGAR_TRABAJO", label: "Lugar de trabajo", group: "Datos laborales" },
  { key: "MUNICIPIO", label: "Municipio", group: "Datos laborales" },
  { key: "HORARIO", label: "Horario", group: "Datos laborales" },
  { key: "FECHA_INGRESO", label: "Fecha de ingreso", group: "Datos laborales" },
  { key: "FECHA_FIN_CONTRATO", label: "Fecha fin de contrato", group: "Datos laborales" },
  { key: "FECHA_SALIDA", label: "Fecha de salida", group: "Datos laborales" },
  { key: "HOY", label: "Fecha de hoy", group: "Fechas" },
  { key: "DIA", label: "Día", group: "Fechas" },
  { key: "MES", label: "Mes", group: "Fechas" },
  { key: "AÑO", label: "Año", group: "Fechas" },
  { key: "LUGAR", label: "Ciudad (municipio)", group: "Fechas" },
  { key: "LOGO", label: "Logo de la empresa (automático)", group: "Logo" },
];

export const DOC_CATEGORIES = [
  { value: "contrato", label: "Contrato" },
  { value: "memorando", label: "Memorando" },
  { value: "permiso", label: "Permiso" },
  { value: "liquidacion", label: "Liquidación" },
  { value: "nomina", label: "Nómina" },
  { value: "dotacion", label: "Entrega de dotación" },
  { value: "descuento_vacaciones", label: "Descuento de vacaciones" },
  { value: "dias_no_laborados", label: "Descuento por días no laborados" },
  { value: "paz_y_salvo", label: "Paz y salvo" },
  { value: "certificado", label: "Certificado laboral" },
  { value: "descargos", label: "Descargos" },
  { value: "terminacion", label: "Terminación" },
  { value: "otros", label: "Otros" },
];

/** Categories of the templates the legacy app seeded; no selector offers them, but old templates keep them. */
export const LEGACY_CATEGORY_LABELS: Record<string, string> = {
  disciplinario: "Disciplinario",
  retiro: "Retiro",
  novedad: "Novedad",
  vacaciones: "Vacaciones",
};

export function categoryLabel(value: string): string {
  return DOC_CATEGORIES.find((c) => c.value === value)?.label ?? LEGACY_CATEGORY_LABELS[value] ?? value;
}

/** The values of the template variables for one employee. */
export function docValues(employee: DocumentEmployee, company: DocumentCompany | undefined): Record<string, string> {
  const today = new Date();
  const dash = "—";
  const first = employee.firstName?.trim() || employee.fullName.split(" ").slice(0, 1).join(" ");
  const last = employee.lastName?.trim() || employee.fullName.split(" ").slice(1).join(" ");
  return {
    NOMBRE: first || employee.fullName,
    APELLIDOS: last || "",
    NOMBRE_COMPLETO: employee.fullName,
    CEDULA: employee.cedula,
    TIPO_DOCUMENTO: ID_TYPE_LABELS[employee.idType ?? "cc"] ?? dash,
    CELULAR: employee.phone ?? dash,
    TELEFONO: employee.landline ?? dash,
    EMAIL: employee.email ?? dash,
    CARGO: employee.position,
    EMPRESA: company?.name ?? "El Imperio",
    NIT: company?.nit?.trim() || dash,
    LUGAR_TRABAJO: employee.workLocation ?? dash,
    MUNICIPIO: employee.municipality ?? dash,
    HORARIO: employee.workSchedule ?? dash,
    FECHA_INGRESO: fmtDate(employee.hireDate),
    FECHA_FIN_CONTRATO: fmtDate(employee.contractEndDate),
    FECHA_SALIDA: fmtDate(employee.exitDate),
    HOY: fmtDate(todayISO()),
    DIA: String(today.getDate()),
    MES: monthLong(today.getMonth()).toLowerCase(),
    AÑO: String(today.getFullYear()),
    LUGAR: employee.municipality ?? employee.workLocation ?? dash,
    LOGO: "",
  };
}

/** Replaces {VARIABLE} with the value of the employee; unknown variables stay as typed. */
export function fillTemplate(body: string, employee: DocumentEmployee, company: DocumentCompany | undefined): string {
  const values = docValues(employee, company);
  return body
    .replace(/\{\s*([A-ZÑÁÉÍÓÚ_]+)\s*\}/g, (match, key: string) => (key in values ? values[key]! : match))
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

/** The template as a draft, before an employee is chosen: every `{VARIABLE}` becomes a blank line to fill. */
export function draftTemplate(body: string): string {
  return body
    .replace(/\{\s*([A-ZÑÁÉÍÓÚ_]+)\s*\}/g, "________")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

/* ------------------------------------------------------ tables in the text */

export type DocBlock = { type: "text"; text: string } | { type: "table"; rows: string[][] } | { type: "signature" } | { type: "employer-signature" };

/** A table line starts with "|", e.g. "| Empleador | {EMPRESA} |". */
function tableCells(line: string): string[] | null {
  const t = line.trim();
  if (!t.startsWith("|")) return null;
  return t
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

/** Splits the document into text blocks, tables (consecutive lines that start with "|") and the places where the worker signs. */
export function docBlocks(text: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) blocks.push({ type: "text", text: buf.join("\n") });
    buf = [];
  };
  for (const line of text.split("\n")) {
    const cells = tableCells(line);
    const marker = line.trim();
    if (marker === SIGNATURE_MARKER || marker === EMPLOYER_SIGNATURE_MARKER) {
      flush();
      blocks.push({ type: marker === SIGNATURE_MARKER ? "signature" : "employer-signature" });
      continue;
    }
    if (!cells) {
      buf.push(line);
      continue;
    }
    flush();
    const last = blocks[blocks.length - 1];
    if (last?.type === "table") last.rows.push(cells);
    else blocks.push({ type: "table", rows: [cells] });
  }
  flush();
  return blocks;
}

/** Relative column widths: the labels (even columns) narrower than the values. */
export function tableColumnWeights(rows: string[][]): number[] {
  const cols = Math.max(...rows.map((r) => r.length));
  return Array.from({ length: cols }, (_, k) => (k % 2 === 0 ? 0.8 : 1.2));
}
