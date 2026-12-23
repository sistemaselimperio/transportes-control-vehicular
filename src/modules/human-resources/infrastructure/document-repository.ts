import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DocumentPorts } from "../application/document-commands";
import { ISLERO_LOGO_KEY, logoExtension, parseStoredLogo } from "../domain/company";
import type { DocumentCompany, DocumentEmployee } from "../domain/document-types";

const { companies, employees, documentTemplates, generatedDocuments, sharedLiquidations, appSettings, user } = schema;

export interface TemplateRow {
  id: string;
  name: string;
  category: string;
  body: string;
  companyId: string | null;
  createdAt: Date;
}

export interface GeneratedDocumentRow {
  id: string;
  templateId: string | null;
  templateName: string;
  employeeName: string;
  companyName: string | null;
  content: string;
  kind: string | null;
  data: Record<string, unknown> | null;
  employeeCedula: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  /** Name of the user who last edited it. */
  updatedByName: string | null;
}

export interface SharedListRow {
  id: string;
  token: string;
  kind: string;
  employeeName: string;
  data: Record<string, unknown>;
  signed: boolean;
  signedAt: Date | null;
  createdAt: Date;
  /** Set when an expired link was renewed; the hour then counts from it. */
  linkRenewedAt: Date | null;
}

/** The employees as the documents read them. Everyone, retired included: documents are also made for people who left. */
export async function loadDocumentEmployees(): Promise<DocumentEmployee[]> {
  const rows = await db
    .select({
      id: employees.id,
      fullName: employees.fullName,
      firstName: employees.firstName,
      lastName: employees.lastName,
      cedula: employees.cedula,
      companyId: employees.companyId,
      position: employees.position,
      hireDate: employees.hireDate,
      contractEndDate: employees.contractEndDate,
      exitDate: employees.exitDate,
      phone: employees.phone,
      landline: employees.landline,
      idType: employees.idType,
      gender: employees.gender,
      email: employees.email,
      municipality: employees.municipality,
      workLocation: employees.workLocation,
      workSchedule: employees.workSchedule,
      address: employees.address,
      contractType: employees.contractType,
      idIssuePlace: employees.idIssuePlace,
      bankName: employees.bankName,
      bankAccountType: employees.bankAccountType,
      bankAccountNumber: employees.bankAccountNumber,
    })
    .from(employees)
    .orderBy(asc(employees.fullName));
  return rows.map((r) => ({ ...r, position: r.position ?? "" }));
}

/** The companies with the storage path of their logo (never sent to the browser as is). */
export async function loadCompanyLogoSources(): Promise<DocumentCompany[]> {
  return db
    .select({ id: companies.id, name: companies.name, nit: companies.nit, logoPath: companies.logoPath, legalRepresentative: companies.legalRepresentative, address: companies.address, city: companies.city }).from(companies).orderBy(asc(companies.name));
}

async function loadIsleroLogoPath(): Promise<string | null> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, ISLERO_LOGO_KEY)).limit(1);
  return (row && parseStoredLogo(row.value)?.path) || null;
}

export async function loadTemplates(): Promise<TemplateRow[]> {
  return db
    .select({ id: documentTemplates.id, name: documentTemplates.name, category: documentTemplates.category, body: documentTemplates.body, companyId: documentTemplates.companyId, createdAt: documentTemplates.createdAt })
    .from(documentTemplates)
    .orderBy(asc(documentTemplates.createdAt));
}

export async function loadGeneratedDocuments(): Promise<GeneratedDocumentRow[]> {
  return db
    .select({
      id: generatedDocuments.id,
      templateId: generatedDocuments.templateId,
      // The template's current name (it may have been renamed since); the saved copy once the template is gone.
      templateName: sql<string>`coalesce(${documentTemplates.name}, ${generatedDocuments.templateName})`,
      employeeName: generatedDocuments.employeeName,
      companyName: generatedDocuments.companyName,
      content: generatedDocuments.content,
      kind: generatedDocuments.kind,
      data: generatedDocuments.data,
      employeeCedula: employees.cedula,
      createdAt: generatedDocuments.createdAt,
      updatedAt: generatedDocuments.updatedAt,
      updatedByName: user.name,
    })
    .from(generatedDocuments)
    .leftJoin(employees, eq(employees.id, generatedDocuments.employeeId))
    .leftJoin(user, eq(user.id, generatedDocuments.updatedBy))
    .leftJoin(documentTemplates, eq(documentTemplates.id, generatedDocuments.templateId))
    .orderBy(desc(generatedDocuments.createdAt));
}

/** The links, without the signature image (it is read on demand: see `loadSharedSignature`). */
export async function loadSharedDocuments(): Promise<SharedListRow[]> {
  const rows = await db
    .select({
      id: sharedLiquidations.id,
      token: sharedLiquidations.token,
      kind: sharedLiquidations.kind,
      employeeName: sharedLiquidations.employeeName,
      data: sharedLiquidations.data,
      signedAt: sharedLiquidations.signedAt,
      createdAt: sharedLiquidations.createdAt,
      linkRenewedAt: sharedLiquidations.linkRenewedAt,
    })
    .from(sharedLiquidations)
    .orderBy(desc(sharedLiquidations.createdAt));
  return rows.map((r) => ({ ...r, signed: r.signedAt !== null }));
}

export async function loadSharedSignature(id: string): Promise<string | null> {
  const [row] = await db.select({ firma: sharedLiquidations.firma }).from(sharedLiquidations).where(eq(sharedLiquidations.id, id)).limit(1);
  return row?.firma ?? null;
}

/** Whether a logo path can be drawn as an image (a PDF logo cannot). */
export const isImageLogo = (path: string | null): boolean => path !== null && logoExtension(path) !== "pdf";

export const documentRepository: DocumentPorts = {
  async findTemplate(id) {
    const [row] = await db.select({ id: documentTemplates.id, name: documentTemplates.name, category: documentTemplates.category }).from(documentTemplates).where(eq(documentTemplates.id, id)).limit(1);
    return row ?? null;
  },
  async insertTemplate(values) {
    const [row] = await db.insert(documentTemplates).values(values).returning({ id: documentTemplates.id });
    return row;
  },
  async updateTemplate(id, values) {
    return (await db.update(documentTemplates).set({ ...values, updatedAt: new Date() }).where(eq(documentTemplates.id, id)).returning({ id: documentTemplates.id })).length > 0;
  },
  async deleteTemplate(id) {
    return (await db.delete(documentTemplates).where(eq(documentTemplates.id, id)).returning({ id: documentTemplates.id })).length > 0;
  },
  async findEmployeeSummary(id) {
    const [row] = await db
      .select({ id: employees.id, fullName: employees.fullName, companyId: employees.companyId, companyName: companies.name, position: employees.position, workLocation: employees.workLocation })
      .from(employees)
      .leftJoin(companies, eq(companies.id, employees.companyId))
      .where(eq(employees.id, id))
      .limit(1);
    return row ?? null;
  },
  async insertGeneratedDocument(values) {
    const [row] = await db.insert(generatedDocuments).values(values).returning({ id: generatedDocuments.id });
    return row;
  },
  async deleteGeneratedDocument(id) {
    return (await db.delete(generatedDocuments).where(eq(generatedDocuments.id, id)).returning({ id: generatedDocuments.id })).length > 0;
  },
  async findGeneratedDocument(id) {
    const [row] = await db
      .select({ id: generatedDocuments.id, kind: generatedDocuments.kind, content: generatedDocuments.content, data: generatedDocuments.data, updatedAt: generatedDocuments.updatedAt, updatedBy: generatedDocuments.updatedBy })
      .from(generatedDocuments)
      .where(eq(generatedDocuments.id, id))
      .limit(1);
    return row ?? null;
  },
  async updateGeneratedDocument(id, values) {
    return (await db.update(generatedDocuments).set(values).where(eq(generatedDocuments.id, id)).returning({ id: generatedDocuments.id })).length > 0;
  },
  async loadLogoSources() {
    const [list, isleroLogoPath] = await Promise.all([loadCompanyLogoSources(), loadIsleroLogoPath()]);
    return { companies: list, isleroLogoPath };
  },
  async insertShared(values) {
    const [row] = await db.insert(sharedLiquidations).values(values).returning({ id: sharedLiquidations.id, token: sharedLiquidations.token });
    return row;
  },
  async findShared(id) {
    const [row] = await db
      .select({
        id: sharedLiquidations.id,
        kind: sharedLiquidations.kind,
        signedAt: sharedLiquidations.signedAt,
        employeeName: sharedLiquidations.employeeName,
        data: sharedLiquidations.data,
        logoPath: sharedLiquidations.logoPath,
        createdBy: sharedLiquidations.createdBy,
        createdAt: sharedLiquidations.createdAt,
        linkRenewedAt: sharedLiquidations.linkRenewedAt,
      })
      .from(sharedLiquidations)
      .where(eq(sharedLiquidations.id, id))
      .limit(1);
    return row ?? null;
  },
  async updateUnsignedShared(id, values) {
    // Only while unsigned: a signature that landed since the page was read wins.
    const rows = await db
      .update(sharedLiquidations)
      .set(values)
      .where(and(eq(sharedLiquidations.id, id), isNull(sharedLiquidations.signedAt)))
      .returning({ id: sharedLiquidations.id });
    return rows.length > 0;
  },
  async renewShared(id, at) {
    // Only while unsigned: a link signed in the meantime needs no new hour.
    const rows = await db
      .update(sharedLiquidations)
      .set({ linkRenewedAt: at })
      .where(and(eq(sharedLiquidations.id, id), isNull(sharedLiquidations.signedAt)))
      .returning({ id: sharedLiquidations.id });
    return rows.length > 0;
  },
  async deleteShared(id) {
    return (await db.delete(sharedLiquidations).where(eq(sharedLiquidations.id, id)).returning({ id: sharedLiquidations.id })).length > 0;
  },
};
