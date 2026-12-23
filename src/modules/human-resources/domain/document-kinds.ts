/**
 * The special documents without their screen parts: how a template is recognized, the initial values, the
 * validation, the history text, what is packed into a signing link and which logo it carries. The screens add
 * the form, the preview and the PDF on top of these (`ui/special-docs.tsx`). The `key` is also the `kind` stored in the links.
 */
import type { DocumentCompany, DocumentEmployee, TemplateLike } from "./document-types";
import { contractChangeText, isContractChange } from "./contract-change-notice";
import { contractNoticeDefaults, validateContractNotice, type ContractNoticeInput } from "./contract-notice";
import { driverContractBody, driverContractDefaults, driverContractText, isDriverContract, validateDriverContract, type DriverContractInput } from "./driver-contract";
import { employmentCertificateDefaults, employmentCertificateText, isEmploymentCertificate, validateEmploymentCertificate, type EmploymentCertificateInput } from "./employment-certificate";
import { isTerminationNotice, terminationText } from "./termination-notice";
import { findSignableDoc, findSpecialDoc } from "./special-document";
import {
  descuentoVacacionesDefaults,
  descuentoVacacionesText,
  isDescuentoVacaciones,
  validateDescuentoVacaciones,
  type DescuentoVacacionesInput,
} from "./vacation-discount";
import { diasNoLaboradosDefaults, diasNoLaboradosText, isDiasNoLaborados, validateDiasNoLaborados, type DiasNoLaboradosInput } from "./unworked-days";
import { dotacionDefaults, dotacionLogoPath, dotacionText, isDotacion, validateDotacion, type DotacionInput } from "./equipment-delivery";
import {
  calcLiquidacion,
  liquidacionLogoPath,
  isLiquidacion,
  liquidacionDefaults,
  liquidacionText,
  validateLiquidacion,
  type LiquidacionInput,
} from "./liquidation";
import { calcNomina, isNomina, nominaDefaults, nominaText, validateNomina, type NominaInput } from "./payroll-slip";

export interface SpecialDocumentContext {
  employee: DocumentEmployee;
  company: DocumentCompany | undefined;
  companies: readonly DocumentCompany[];
}

export interface LogoContext {
  companies: readonly DocumentCompany[];
  isleroLogoPath: string | null | undefined;
}

export interface DocumentSpec<I> {
  key: string;
  /** Lowercase name for sentences: "liquidación", "entrega de dotación". */
  label: string;
  matches: (t: TemplateLike) => boolean;
  defaults: (ctx: SpecialDocumentContext) => I;
  /** The message for the user, or null when valid. */
  validate: (input: I) => string | null;
  /** Plain text saved in the history. */
  toText: (input: I) => string;
  /** The logo the document defines by itself; absent = the company of the employee (or the islero logo) decides. */
  logoPath?: (input: I, ctx: LogoContext) => string | null;
  /** Present when the document can be shared for the worker to sign: what the link stores. */
  pack?: (input: I) => Record<string, unknown>;
}

const liquidacion: DocumentSpec<LiquidacionInput> = {
  key: "liquidacion",
  label: "liquidación",
  matches: isLiquidacion,
  defaults: ({ employee, company }) => liquidacionDefaults(employee, company),
  validate: validateLiquidacion,
  toText: (i) => liquidacionText(i, calcLiquidacion(i)),
  logoPath: (i, { companies, isleroLogoPath }) => liquidacionLogoPath(i, companies, isleroLogoPath),
  pack: (i) => ({ input: i, calc: calcLiquidacion(i) }),
};

const nomina: DocumentSpec<NominaInput> = {
  key: "nomina",
  label: "nómina",
  matches: isNomina,
  defaults: ({ employee }) => nominaDefaults(employee),
  validate: validateNomina,
  toText: (i) => nominaText(i, calcNomina(i)),
  pack: (i) => ({ input: i, calc: calcNomina(i) }),
};

const dotacion: DocumentSpec<DotacionInput> = {
  key: "dotacion",
  label: "entrega de dotación",
  matches: isDotacion,
  defaults: ({ employee }) => dotacionDefaults(employee),
  validate: validateDotacion,
  toText: dotacionText,
  logoPath: (i, { companies }) => dotacionLogoPath(i.empresaId, companies),
  pack: (i) => ({ input: i }),
};

const descuentoVacaciones: DocumentSpec<DescuentoVacacionesInput> = {
  key: "descuento_vacaciones",
  label: "autorización de descuento de vacaciones",
  matches: isDescuentoVacaciones,
  defaults: ({ employee, company }) => descuentoVacacionesDefaults(employee, company),
  validate: validateDescuentoVacaciones,
  toText: descuentoVacacionesText,
  logoPath: (i, { companies }) => dotacionLogoPath(i.empresaId, companies),
  pack: (i) => ({ input: i }),
};

const diasNoLaborados: DocumentSpec<DiasNoLaboradosInput> = {
  key: "dias_no_laborados",
  label: "autorización de descuento por días no laborados",
  matches: isDiasNoLaborados,
  defaults: ({ employee, company }) => diasNoLaboradosDefaults(employee, company),
  validate: validateDiasNoLaborados,
  toText: diasNoLaboradosText,
  logoPath: (i, { companies }) => dotacionLogoPath(i.empresaId, companies),
  pack: (i) => ({ input: i }),
};

const preavisoModificacion: DocumentSpec<ContractNoticeInput> = {
  key: "preaviso_modificacion",
  label: "preaviso de modificación de contrato",
  matches: isContractChange,
  defaults: ({ employee, company }) => contractNoticeDefaults(employee, company),
  validate: validateContractNotice,
  toText: contractChangeText,
  logoPath: (i, { companies }) => dotacionLogoPath(i.empresaId, companies),
  pack: (i) => ({ input: i }),
};

const preavisoTerminacion: DocumentSpec<ContractNoticeInput> = {
  ...preavisoModificacion,
  key: "preaviso_terminacion",
  label: "preaviso de terminación de contrato",
  matches: isTerminationNotice,
  toText: terminationText,
};

const contratoConductor: DocumentSpec<DriverContractInput> = {
  key: "contrato_conductor",
  label: "contrato de trabajo",
  matches: isDriverContract,
  defaults: ({ employee, company }) => driverContractDefaults(employee, company),
  validate: validateDriverContract,
  toText: driverContractText,
  logoPath: (i, { companies }) => dotacionLogoPath(i.empresaId, companies),
  // The link keeps the clauses it was sent with: a later change of the text must not alter a signed contract.
  pack: (i) => ({ input: i, texto: driverContractBody(i) }),
};

/** Only the company signs it, by hand: it has no `pack`, so it is never shared for signing. */
const certificadoLaboral: DocumentSpec<EmploymentCertificateInput> = {
  key: "certificado_laboral",
  label: "certificado laboral",
  matches: isEmploymentCertificate,
  defaults: ({ employee, company }) => employmentCertificateDefaults(employee, company),
  validate: validateEmploymentCertificate,
  toText: employmentCertificateText,
  logoPath: (i, { companies }) => dotacionLogoPath(i.empresaId, companies),
};

// The specs are typed by their own input; the lists below hold them all, so the input is `any` there.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDocumentSpec = DocumentSpec<any>;

/** The order matters: the first one that matches the template wins. */
export const SPECIAL_DOCUMENT_SPECS: readonly AnyDocumentSpec[] = [liquidacion, nomina, dotacion, descuentoVacaciones, diasNoLaborados, preavisoModificacion, preavisoTerminacion, contratoConductor, certificadoLaboral];

export const SIGNABLE_KINDS = ["liquidacion", "nomina", "dotacion", "descuento_vacaciones", "dias_no_laborados", "preaviso_modificacion", "preaviso_terminacion", "contrato_conductor"] as const;
export type SignableKind = (typeof SIGNABLE_KINDS)[number];

export function findSpecialSpec(template: TemplateLike): AnyDocumentSpec | undefined {
  return findSpecialDoc(SPECIAL_DOCUMENT_SPECS, template);
}

export function findSignableSpec(kind: string): AnyDocumentSpec | undefined {
  return findSignableDoc(
    SPECIAL_DOCUMENT_SPECS.map((s) => ({ ...s, share: s.pack })),
    kind,
  );
}

/** What a signing link of this kind stores for an input. Throws for a kind that cannot be shared. */
export function shareData(kind: string, input: unknown): Record<string, unknown> {
  const spec = SPECIAL_DOCUMENT_SPECS.find((s) => s.key === kind);
  if (!spec?.pack) throw new Error(`Document kind cannot be shared: ${kind}`);
  return spec.pack(input);
}

/** The logo path the document defines by itself; undefined when it does not (the employee's company decides). */
export function specLogoPath(kind: string, input: unknown, ctx: LogoContext): string | null | undefined {
  return SPECIAL_DOCUMENT_SPECS.find((s) => s.key === kind)?.logoPath?.(input, ctx);
}
