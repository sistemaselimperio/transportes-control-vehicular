/** Liquidación de prestaciones: cálculo, valores iniciales y texto plano para el historial. Ported as the legacy app had it. */

import { MONTHS_LONG, calendarDaysInclusive, parseDate, todayISO } from "./document-dates";
import type { DocumentCompany, DocumentEmployee } from "./document-types";

/**
 * Old dependency keys, kept only to read documents shared before the company was chosen by id: they stored the key
 * and the name, and the logo is found by the same name match the old selector used.
 */
const LEGACY_DEPENDENCIA_MATCH: Record<string, RegExp> = {
  transportes: /transportes/i,
  fabian: /fabi[aá]n/i,
  sandra: /sandra/i,
  comercializadora: /comercializadora/i,
  plantuladora: /plantuladora/i,
};

/** The company an old dependency key pointed to; undefined for "ninguna", the service station or an unknown key. */
export function legacyDependenciaCompany<C extends { name: string }>(
  key: string | undefined,
  companies: readonly C[],
): C | undefined {
  const match = key ? LEGACY_DEPENDENCIA_MATCH[key] : undefined;
  return match ? companies.find((c) => match.test(c.name)) : undefined;
}

type DependenciaRef = Pick<LiquidacionInput, "empresaId" | "dependenciaKey">;

/** The company id of a liquidation: the selected one, or the one an old dependency key pointed to. */
export function legacyEmpresaId(i: DependenciaRef, companies: readonly DocumentCompany[]): string | null {
  return i.empresaId ?? legacyDependenciaCompany(i.dependenciaKey, companies)?.id ?? null;
}

/** Selecting a company in the form: its id and name go to the document; an old dependency key is dropped. */
export function selectDependencia(
  input: LiquidacionInput,
  empresaId: string | null,
  companies: readonly DocumentCompany[],
): LiquidacionInput {
  const company = companies.find((c) => c.id === empresaId);
  const { dependenciaKey: _legacy, ...rest } = input;
  void _legacy;
  return { ...rest, empresaId: company?.id ?? null, dependencia: company?.name ?? "" };
}

/**
 * Logo of the liquidation: the selected company's. A document shared with an old dependency key keeps the logo
 * that key had (the islero logo for the service station).
 */
export function liquidacionLogoPath(
  i: DependenciaRef,
  companies: readonly DocumentCompany[],
  isleroLogoPath: string | null | undefined,
): string | null {
  if (i.empresaId) return companies.find((c) => c.id === i.empresaId)?.logoPath ?? null;
  if (i.dependenciaKey === "eds") return isleroLogoPath ?? null;
  return legacyDependenciaCompany(i.dependenciaKey, companies)?.logoPath ?? null;
}

export interface LiquidacionInput {
  ciudad: string;
  /** Fecha del documento (ISO). */
  fecha: string;
  nombre: string;
  cedula: string;
  cargo: string;
  /** Empresa elegida (define el logo); null = sin empresa. */
  empresaId: string | null;
  /** Solo en liquidaciones compartidas antes de elegir la empresa por id: la clave de dependencia de entonces. */
  dependenciaKey?: string;
  /** Nombre de la dependencia tal como sale en el documento. */
  dependencia: string;
  /** ISO */
  fechaIngreso: string;
  /** ISO */
  fechaHasta: string;
  diasServicio: number;
  salario: number;
  auxilio: number;
  diasCesantias: number;
  diasIntereses: number;
  diasPrima: number;
  diasVacaciones: number;
  /** Divisores por concepto (360 / 360 / 360 / 720 por defecto). */
  divCesantias: number;
  divIntereses: number;
  divPrima: number;
  divVacaciones: number;
  /** Tasa de intereses de cesantías (0.12 = 12 %). */
  tasaIntereses: number;
  /** Valor de cesantías para los intereses; null = usa el calculado. */
  valorCesantias: number | null;
  /** Observación libre de quien genera la liquidación (opcional). */
  observaciones?: string;
}

export interface LiquidacionCalc {
  base: number;
  cesantias: number;
  /** Valor de cesantías usado para los intereses. */
  valorCesantias: number;
  intereses: number;
  prima: number;
  vacaciones: number;
  total: number;
}

/** a × b / d, redondeado al peso; 0 si el divisor no es válido. */
function prorata(value: number, dias: number, div: number): number {
  return div > 0 ? Math.round((value * dias) / div) : 0;
}

export function calcLiquidacion(i: LiquidacionInput): LiquidacionCalc {
  const base = i.salario + i.auxilio;
  const cesantias = prorata(base, i.diasCesantias, i.divCesantias);
  const valorCesantias = i.valorCesantias ?? cesantias;
  const intereses = prorata(valorCesantias * i.tasaIntereses, i.diasIntereses, i.divIntereses);
  const prima = prorata(base, i.diasPrima, i.divPrima);
  const vacaciones = prorata(i.salario, i.diasVacaciones, i.divVacaciones);
  return {
    base,
    cesantias,
    valorCesantias,
    intereses,
    prima,
    vacaciones,
    total: cesantias + intereses + prima + vacaciones,
  };
}

/** 0.12 → "0,12" */
export function fmtTasa(n: number): string {
  return String(n).replace(".", ",");
}

const copFmt = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function fmtCOP(n: number): string {
  return copFmt.format(Number.isFinite(n) ? n : 0);
}

export function isLiquidacion(t: { category?: string | null; name?: string | null }): boolean {
  return t.category === "liquidacion" || /liquidaci[oó]n/i.test(t.name ?? "");
}

export function validateLiquidacion(i: LiquidacionInput): string | null {
  if (!(i.salario > 0)) return "Ingresa el salario básico mensual.";
  if (!i.fechaIngreso || !i.fechaHasta || i.fechaHasta < i.fechaIngreso) {
    return "Revisa las fechas de ingreso y retiro.";
  }
  return null;
}

export function liquidacionDefaults(
  employee: DocumentEmployee,
  company: DocumentCompany | undefined | null,
): LiquidacionInput {
  const hoy = todayISO();
  const fechaHasta = employee.exitDate || hoy;
  const fechaIngreso = employee.hireDate || "";
  const diasServicio = fechaIngreso ? calendarDaysInclusive(fechaIngreso, fechaHasta) : 0;
  return {
    ciudad: employee.municipality || "Chiquinquirá",
    fecha: hoy,
    nombre: employee.fullName,
    cedula: employee.cedula,
    cargo: employee.position,
    empresaId: company?.id ?? null,
    dependencia: company?.name ?? "",
    fechaIngreso,
    fechaHasta,
    diasServicio,
    salario: 0,
    auxilio: 0,
    diasCesantias: diasServicio,
    diasIntereses: diasServicio,
    diasPrima: diasServicio,
    diasVacaciones: diasServicio,
    divCesantias: 360,
    divIntereses: 360,
    divPrima: 360,
    divVacaciones: 720,
    tasaIntereses: 0.12,
    valorCesantias: null,
    observaciones: "",
  };
}

/** "SEPTIEMBRE 07 2026" */
export function fmtFechaLarga(iso: string): string {
  if (!iso) return "";
  const d = parseDate(iso);
  return `${MONTHS_LONG[d.getMonth()]?.toUpperCase() ?? ""} ${String(d.getDate()).padStart(2, "0")} ${d.getFullYear()}`;
}

/** "CHIQUINQUIRÁ, SEPTIEMBRE 10 DE 2026" */
export function fmtCiudadFecha(ciudad: string, iso: string): string {
  if (!iso) return ciudad.toUpperCase();
  const d = parseDate(iso);
  const mes = MONTHS_LONG[d.getMonth()]?.toUpperCase() ?? "";
  return `${ciudad.toUpperCase()}, ${mes} ${String(d.getDate()).padStart(2, "0")} DE ${d.getFullYear()}`;
}

/** "EN CONSTANCIA FIRMO EN {CIUDAD} A LOS {DD} DÍAS DEL MES DE {MES} DE {AÑO}" */
export function constanciaLine(i: LiquidacionInput): string {
  const d = parseDate(i.fechaHasta || todayISO());
  const mes = MONTHS_LONG[d.getMonth()]?.toUpperCase() ?? "";
  return `EN CONSTANCIA FIRMO EN ${i.ciudad.toUpperCase()} A LOS ${String(d.getDate()).padStart(2, "0")} DÍAS DEL MES DE ${mes} DE ${d.getFullYear()}`;
}

export function pazYSalvoLine(i: LiquidacionInput): string {
  return `QUE ${i.dependencia.toUpperCase()} HA QUEDADO TOTALMENTE A PAZ Y SALVO, CONMIGO POR TODO CONCEPTO RECIBIENDO MI LIQUIDACIÓN A ENTERA SATISFACCIÓN`;
}

export function liquidacionText(i: LiquidacionInput, c: LiquidacionCalc): string {
  return [
    "LIQUIDACIÓN",
    "",
    `CIUDAD Y FECHA: ${fmtCiudadFecha(i.ciudad, i.fecha)}`,
    `DEPENDENCIA: ${i.dependencia.toUpperCase()}`,
    `NOMBRE DEL TRABAJADOR: ${i.nombre.toUpperCase()}`,
    `CÉDULA: ${i.cedula} DE ${i.ciudad.toUpperCase()}`,
    `CARGO: ${i.cargo.toUpperCase()}`,
    `FECHA DE INGRESO: ${fmtFechaLarga(i.fechaIngreso)}`,
    `HASTA: ${fmtFechaLarga(i.fechaHasta)}`,
    `NÚMERO DÍAS SERVICIO: ${i.diasServicio}`,
    `SALARIO BÁSICO MENSUAL: ${fmtCOP(i.salario)}`,
    `AUXILIO DE TRANSPORTE: ${fmtCOP(i.auxilio)}`,
    "",
    `1 CESANTÍAS: ${i.diasCesantias}/${i.divCesantias} x ${fmtCOP(c.base)} = ${fmtCOP(c.cesantias)}`,
    `2 INTERESES CESANTÍAS: ${fmtCOP(c.valorCesantias)} x ${i.diasIntereses}/${i.divIntereses} x ${fmtTasa(i.tasaIntereses)} = ${fmtCOP(c.intereses)}`,
    `3 PRIMA DE SERVICIOS: ${i.diasPrima}/${i.divPrima} x ${fmtCOP(c.base)} = ${fmtCOP(c.prima)}`,
    `4 VACACIONES: ${i.diasVacaciones}/${i.divVacaciones} x ${fmtCOP(i.salario)} = ${fmtCOP(c.vacaciones)}`,
    "",
    `TOTAL LIQUIDACIÓN: ${fmtCOP(c.total)}`,
    "",
    ...(i.observaciones?.trim() ? [`NOTA: ${i.observaciones.trim()}`, ""] : []),
    "HAGO CONSTAR",
    pazYSalvoLine(i),
    constanciaLine(i),
  ].join("\n");
}
