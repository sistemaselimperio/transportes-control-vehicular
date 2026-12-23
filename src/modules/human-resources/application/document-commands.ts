/**
 * Commands of the documents page: templates, the history of generated documents and the documents shared by
 * link for signing. The rules live in the domain; this layer talks to the ports and turns a refusal into a
 * `HumanResourcesError`. Every command runs after its action has checked `requireHumanResources()`.
 */
import { HumanResourcesError } from "../domain/employee";
import type { DocumentCompany } from "../domain/document-types";
import { findSignableSpec, findSpecialSpec, shareData, specLogoPath } from "../domain/document-kinds";
import { defaultLogoRef, isEditableHistory, isIsleroStaff, logoPathOfRef } from "../domain/history-snapshot";
import { isEditableShared } from "../domain/shared-document";
import { canRenewSigningLink } from "../domain/signing";
import { parseShareInput, type TemplateValues } from "./document-schemas";

export interface TemplateRecord {
  id: string;
  name: string;
  category: string;
}

export interface EmployeeSummary {
  id: string;
  fullName: string;
  companyId: string | null;
  companyName: string | null;
  position: string | null;
  workLocation: string | null;
}

export interface SharedDocumentRow {
  id: string;
  kind: string;
  signedAt: Date | null;
  employeeName: string;
  data: Record<string, unknown>;
  logoPath: string | null;
  createdBy: string | null;
  createdAt: Date;
  /** Set when an expired link was renewed. */
  linkRenewedAt: Date | null;
}

export interface GeneratedDocumentValues {
  templateId: string;
  templateName: string;
  employeeId: string;
  employeeName: string;
  companyName: string | null;
  content: string;
  /** Key of the special document, null for a plain text one. */
  kind: string | null;
  /** The snapshot that rebuilds the PDF (see `domain/history-snapshot`). */
  data: Record<string, unknown> | null;
}

/** A history row as the edit reads it. */
export interface GeneratedDocumentRecord {
  id: string;
  kind: string | null;
  content: string;
  data: Record<string, unknown> | null;
  updatedAt: Date | null;
  updatedBy: string | null;
}

export interface DocumentPorts {
  findTemplate(id: string): Promise<TemplateRecord | null>;
  insertTemplate(values: TemplateValues): Promise<{ id: string }>;
  /** False when the template does not exist. */
  updateTemplate(id: string, values: TemplateValues): Promise<boolean>;
  deleteTemplate(id: string): Promise<boolean>;
  findEmployeeSummary(id: string): Promise<EmployeeSummary | null>;
  insertGeneratedDocument(values: GeneratedDocumentValues): Promise<{ id: string }>;
  deleteGeneratedDocument(id: string): Promise<boolean>;
  findGeneratedDocument(id: string): Promise<GeneratedDocumentRecord | null>;
  /** Overwrites the text and the snapshot of a history row; false when it is gone. */
  updateGeneratedDocument(id: string, values: { content: string; data: Record<string, unknown>; updatedAt: Date; updatedBy: string }): Promise<boolean>;
  /** The companies with their logo paths in storage and the islero logo path. */
  loadLogoSources(): Promise<{ companies: DocumentCompany[]; isleroLogoPath: string | null }>;
  insertShared(values: { employeeId: string; employeeName: string; kind: string; data: Record<string, unknown>; logoPath: string | null; createdBy: string }): Promise<{ id: string; token: string }>;
  findShared(id: string): Promise<SharedDocumentRow | null>;
  /** Writes only while the link is still unsigned; false when it is signed or gone. */
  updateUnsignedShared(id: string, values: { employeeName: string; data: Record<string, unknown>; logoPath: string | null }): Promise<boolean>;
  /** Starts another hour for a link; only while it is unsigned (false when it is signed or gone). */
  renewShared(id: string, at: Date): Promise<boolean>;
  deleteShared(id: string): Promise<boolean>;
}

const GONE_TEMPLATE = "El documento base ya no existe.";
const GONE_EMPLOYEE = "El empleado ya no existe.";
const GONE_HISTORY = "El registro ya no existe.";
const GONE_SHARED = "El documento compartido ya no existe.";
const SIGNED = "El trabajador ya firmó esta liquidación; no se puede editar.";
const ALREADY_SIGNED = "El documento ya está firmado; no necesita renovarse.";

export function createDocumentCommands(deps: { ports: DocumentPorts; now?: () => Date }) {
  const { ports, now = () => new Date() } = deps;

  return {
    /* ------------------------------- templates ------------------------------- */

    createTemplate(values: TemplateValues): Promise<{ id: string }> {
      return ports.insertTemplate(values);
    },

    /** The special documents (liquidation, payroll, ...) do not use the text of their template: they are not edited. */
    async updateTemplate(id: string, values: TemplateValues): Promise<void> {
      const template = await ports.findTemplate(id);
      if (!template) throw new HumanResourcesError(GONE_TEMPLATE);
      if (findSpecialSpec(template)) throw new HumanResourcesError("Los documentos especiales no se editan.");
      if (!(await ports.updateTemplate(id, values))) throw new HumanResourcesError(GONE_TEMPLATE);
    },

    async deleteTemplate(id: string): Promise<void> {
      if (!(await ports.deleteTemplate(id))) throw new HumanResourcesError(GONE_TEMPLATE);
    },

    /* ------------------------------ the history ------------------------------ */

    /** The names are copied from the template and the employee, not taken from the screen. */
    async saveGeneratedDocument(input: { templateId: string; employeeId: string; content: string; kind?: string | null; data?: Record<string, unknown> | null }): Promise<void> {
      const [template, employee] = await Promise.all([ports.findTemplate(input.templateId), ports.findEmployeeSummary(input.employeeId)]);
      if (!template) throw new HumanResourcesError(GONE_TEMPLATE);
      if (!employee) throw new HumanResourcesError(GONE_EMPLOYEE);
      await ports.insertGeneratedDocument({
        templateId: template.id,
        templateName: template.name,
        employeeId: employee.id,
        employeeName: employee.fullName,
        companyName: employee.companyName,
        content: input.content,
        kind: input.kind ?? null,
        data: input.data ?? null,
      });
    },

    /** Rewrites a liquidation of the history: the input is validated again and the text is rebuilt like the generator does. */
    async updateGeneratedLiquidation(actorId: string, id: string, input: unknown): Promise<void> {
      const row = await ports.findGeneratedDocument(id);
      if (!row) throw new HumanResourcesError(GONE_HISTORY);
      if (!isEditableHistory(row)) throw new HumanResourcesError("Solo se pueden editar las liquidaciones.");
      const spec = findSignableSpec("liquidacion")!;
      const liquidation = parseShareInput("liquidacion", input);
      const problem = spec.validate(liquidation);
      if (problem) throw new HumanResourcesError(problem);
      const updated = await ports.updateGeneratedDocument(id, {
        content: spec.toText(liquidation),
        // The logo reference the row was generated with stays; the liquidation picks its own logo from the input.
        data: { ...row.data, input: liquidation },
        updatedAt: now(),
        updatedBy: actorId,
      });
      if (!updated) throw new HumanResourcesError(GONE_HISTORY);
    },

    async deleteGeneratedDocument(id: string): Promise<void> {
      if (!(await ports.deleteGeneratedDocument(id))) throw new HumanResourcesError(GONE_HISTORY);
    },

    /* ------------------------------ signing links ----------------------------- */

    /** Shares a document for the worker to sign. The packed data and the logo are computed here, not trusted from the screen. */
    async shareDocument(actorId: string, input: { employeeId: string; kind: string; input: unknown }): Promise<{ id: string; token: string }> {
      const spec = findSignableSpec(input.kind);
      if (!spec) throw new HumanResourcesError("Este documento no se puede compartir.");
      const document = parseShareInput(input.kind, input.input);
      const problem = spec.validate(document);
      if (problem) throw new HumanResourcesError(problem);
      const employee = await ports.findEmployeeSummary(input.employeeId);
      if (!employee) throw new HumanResourcesError(GONE_EMPLOYEE);
      const logos = await ports.loadLogoSources();
      const ownLogo = specLogoPath(input.kind, document, logos);
      // A document without its own logo takes the employee's one; the reference is kept so the signed PDF draws the same.
      const logoRef = ownLogo === undefined ? defaultLogoRef({ isIslero: isIsleroStaff(employee) && logos.isleroLogoPath !== null, companyId: employee.companyId }) : null;
      const data = shareData(input.kind, document);
      return ports.insertShared({
        employeeId: employee.id,
        employeeName: employee.fullName,
        kind: input.kind,
        data: ownLogo === undefined ? { ...data, logoRef } : data,
        logoPath: ownLogo === undefined ? logoPathOfRef(logoRef, logos.companies, logos.isleroLogoPath) : ownLogo,
        createdBy: actorId,
      });
    },

    /** Edits a liquidation the worker has not signed yet; the link stays the same. */
    async updateSharedLiquidation(id: string, input: unknown): Promise<void> {
      const shared = await ports.findShared(id);
      if (!shared) throw new HumanResourcesError(GONE_SHARED);
      if (shared.kind !== "liquidacion") throw new HumanResourcesError("Solo se pueden editar las liquidaciones.");
      if (!isEditableShared(shared)) throw new HumanResourcesError(SIGNED);
      const liquidation = parseShareInput("liquidacion", input);
      const problem = findSignableSpec("liquidacion")!.validate(liquidation);
      if (problem) throw new HumanResourcesError(problem);
      const logos = await ports.loadLogoSources();
      const updated = await ports.updateUnsignedShared(id, {
        employeeName: liquidation.nombre.trim() || shared.employeeName,
        data: shareData("liquidacion", liquidation),
        logoPath: specLogoPath("liquidacion", liquidation, logos) ?? null,
      });
      if (!updated) throw new HumanResourcesError(SIGNED);
    },

    /** Another hour for an expired, unsigned link; the token stays the same. */
    async renewSharedDocument(id: string): Promise<void> {
      const shared = await ports.findShared(id);
      if (!shared) throw new HumanResourcesError(GONE_SHARED);
      const at = now();
      if (shared.signedAt) throw new HumanResourcesError(ALREADY_SIGNED);
      if (!canRenewSigningLink(shared, at)) throw new HumanResourcesError("El link todavía está vigente.");
      if (!(await ports.renewShared(id, at))) throw new HumanResourcesError(ALREADY_SIGNED);
    },

    async deleteSharedDocument(id: string): Promise<void> {
      if (!(await ports.deleteShared(id))) throw new HumanResourcesError(GONE_SHARED);
    },
  };
}
