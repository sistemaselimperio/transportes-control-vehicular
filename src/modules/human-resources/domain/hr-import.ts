/**
 * Maps the rows of the legacy HR app's JSON export (snake_case columns, as dumped from its
 * database) to insert rows of the `recursos_humanos` tables. Pure: reading files and writing to
 * the database belong to `scripts/import-hr-foundation.ts`.
 */
import { legacyKindOf, stripKind } from "./shared-document";
import type { appSettings, companies, documentTemplates, employees, generatedDocuments, holidays, importBatches, incapacities, leaves, licenses, payrollPeriods, sharedLiquidations, terminations, vacationEntitlements, vacations } from "@/db/hr-schema";

export type CompanyInsert = typeof companies.$inferInsert;
export type EmployeeInsert = typeof employees.$inferInsert;
export type TerminationInsert = typeof terminations.$inferInsert;
export type ImportBatchInsert = typeof importBatches.$inferInsert;
export type IncapacityInsert = typeof incapacities.$inferInsert;
export type LeaveInsert = typeof leaves.$inferInsert;
export type LicenseInsert = typeof licenses.$inferInsert;
export type VacationInsert = typeof vacations.$inferInsert;
export type EntitlementInsert = typeof vacationEntitlements.$inferInsert;
export type HolidayInsert = typeof holidays.$inferInsert;
export type AppSettingInsert = typeof appSettings.$inferInsert;
export type PayrollPeriodInsert = typeof payrollPeriods.$inferInsert;
export type DocumentTemplateInsert = typeof documentTemplates.$inferInsert;
export type GeneratedDocumentInsert = typeof generatedDocuments.$inferInsert;
export type SharedDocumentInsert = typeof sharedLiquidations.$inferInsert;

type SourceRow = Record<string, unknown>;

/** A required text column: a non-empty string, or the import fails naming the column. */
function required(row: SourceRow, column: string): string {
  const value = row[column];
  if (typeof value !== "string" || value === "") throw new Error(`Row without ${column}: ${JSON.stringify(row)}`);
  return value;
}

/** An optional text column: absent or null becomes null; anything else is kept as it is. */
function text(row: SourceRow, column: string): string | null {
  const value = row[column];
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new Error(`Column ${column} is not text: ${JSON.stringify(value)}`);
  return value;
}

/** A text column with a database default, used when the export does not carry the column at all. */
function textOr(row: SourceRow, column: string, fallback: string): string {
  const value = row[column];
  if (value === undefined) return fallback;
  if (typeof value !== "string") throw new Error(`Column ${column} is not text: ${JSON.stringify(value)}`);
  return value;
}

function boolOr(row: SourceRow, column: string, fallback: boolean): boolean {
  const value = row[column];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") throw new Error(`Column ${column} is not a boolean: ${JSON.stringify(value)}`);
  return value;
}

/** A `date` column: "YYYY-MM-DD", or a timestamp-shaped string cut down to its calendar day. */
function date(row: SourceRow, column: string): string | null {
  const value = row[column];
  if (value === undefined || value === null) return null;
  const match = typeof value === "string" ? /^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$/.exec(value) : null;
  if (!match) throw new Error(`Column ${column} is not a date: ${JSON.stringify(value)}`);
  return match[1];
}

/** A required `timestamptz` column. */
function timestamp(row: SourceRow, column: string): Date {
  const value = row[column];
  const parsed = typeof value === "string" ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) throw new Error(`Column ${column} is not a timestamp: ${JSON.stringify(value)}`);
  return parsed;
}

export function mapCompanyRow(row: SourceRow): CompanyInsert {
  return {
    id: required(row, "id"),
    name: required(row, "name"),
    nit: text(row, "nit"),
    logoPath: text(row, "logo_path"),
    logoName: text(row, "logo_name"),
    createdAt: timestamp(row, "created_at"),
  };
}

export function mapEmployeeRow(row: SourceRow): EmployeeInsert {
  return {
    id: required(row, "id"),
    cedula: required(row, "cedula"),
    companyId: text(row, "company_id"),
    fullName: required(row, "full_name"),
    firstName: text(row, "first_name"),
    lastName: text(row, "last_name"),
    idType: textOr(row, "id_type", "cc"),
    idIssuePlace: text(row, "id_issue_place"),
    email: text(row, "email"),
    phone: text(row, "phone"),
    landline: text(row, "landline"),
    address: text(row, "address"),
    municipality: text(row, "municipality"),
    position: text(row, "position"),
    workLocation: text(row, "work_location"),
    workSchedule: text(row, "work_schedule"),
    folderNumber: text(row, "folder_number"),
    contractType: textOr(row, "contract_type", "fijo"),
    contractEndDate: date(row, "contract_end_date"),
    contractNote: text(row, "contract_note"),
    hireDate: date(row, "hire_date"),
    exitDate: date(row, "exit_date"),
    status: textOr(row, "status", "activo"),
    hasMedicalExam: boolOr(row, "has_medical_exam", false),
    medicalExamDate: date(row, "medical_exam_date"),
    eps: text(row, "eps"),
    arl: text(row, "arl"),
    pensionFund: text(row, "pension_fund"),
    severanceFund: text(row, "severance_fund"),
    compensationFund: text(row, "compensation_fund"),
    bankName: text(row, "bank_name"),
    bankAccountType: text(row, "bank_account_type"),
    bankAccountNumber: text(row, "bank_account_number"),
    contact1Name: text(row, "contact1_name"),
    contact1Phone: text(row, "contact1_phone"),
    contact1Relationship: text(row, "contact1_relationship"),
    contact2Name: text(row, "contact2_name"),
    contact2Phone: text(row, "contact2_phone"),
    contact2Relationship: text(row, "contact2_relationship"),
    notes: text(row, "notes"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

/** A non-negative integer column with a database default, used when the export does not carry it. */
function intOr(row: SourceRow, column: string, fallback: number): number {
  const value = row[column];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value)) throw new Error(`Column ${column} is not an integer: ${JSON.stringify(value)}`);
  return value;
}

/** A required `date` column. */
function requiredDate(row: SourceRow, column: string): string {
  const value = date(row, column);
  if (value === null) throw new Error(`Row without ${column}: ${JSON.stringify(row)}`);
  return value;
}

export function mapTerminationRow(row: SourceRow): TerminationInsert {
  return {
    id: required(row, "id"),
    employeeId: required(row, "employee_id"),
    type: textOr(row, "type", "vencimiento"),
    exitDate: requiredDate(row, "exit_date"),
    reason: text(row, "reason"),
    settlementPaid: boolOr(row, "settlement_paid", false),
    notes: text(row, "notes"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

/** The legacy author is a Supabase auth id with no counterpart here, so it is dropped (`createdBy` stays null). */
export function mapImportBatchRow(row: SourceRow): ImportBatchInsert {
  const errors = row.errors ?? [];
  if (!Array.isArray(errors)) throw new Error(`Column errors is not a list: ${JSON.stringify(errors)}`);
  return {
    id: required(row, "id"),
    fileName: required(row, "file_name"),
    totalRows: intOr(row, "total_rows", 0),
    createdCount: intOr(row, "created_count", 0),
    updatedCount: intOr(row, "updated_count", 0),
    errorCount: intOr(row, "error_count", 0),
    errors: errors as ImportBatchInsert["errors"],
    createdBy: null,
    createdAt: timestamp(row, "created_at"),
  };
}

/** A `numeric` column, as the text node-postgres reads and writes it; a number or numeric text in the export, or the table default when absent. */
function numericOr(row: SourceRow, column: string, fallback: string): string {
  const value = row[column];
  if (value === undefined || value === null) return fallback;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) return value;
  throw new Error(`Column ${column} is not a number: ${JSON.stringify(value)}`);
}

/** A required integer column. */
function requiredInt(row: SourceRow, column: string): number {
  const value = row[column];
  if (typeof value !== "number" || !Number.isInteger(value)) throw new Error(`Column ${column} is not an integer: ${JSON.stringify(value)}`);
  return value;
}

export function mapIncapacityRow(row: SourceRow): IncapacityInsert {
  return {
    id: required(row, "id"),
    employeeId: required(row, "employee_id"),
    type: textOr(row, "type", "general"),
    startDate: requiredDate(row, "start_date"),
    endDate: requiredDate(row, "end_date"),
    // Still the path in the legacy bucket: `npm run db:import-hr-files` moves the file and rewrites it.
    certificatePath: text(row, "certificate_path"),
    notes: text(row, "notes"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

export function mapLeaveRow(row: SourceRow): LeaveInsert {
  return {
    id: required(row, "id"),
    employeeId: required(row, "employee_id"),
    type: textOr(row, "type", "sin_pago"),
    startDate: requiredDate(row, "start_date"),
    endDate: requiredDate(row, "end_date"),
    days: numericOr(row, "days", "1"),
    reason: textOr(row, "reason", ""),
    notes: text(row, "notes"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

export function mapLicenseRow(row: SourceRow): LicenseInsert {
  return {
    id: required(row, "id"),
    employeeId: required(row, "employee_id"),
    type: textOr(row, "type", "maternidad"),
    startDate: requiredDate(row, "start_date"),
    endDate: requiredDate(row, "end_date"),
    days: numericOr(row, "days", "1"),
    reason: textOr(row, "reason", ""),
    notes: text(row, "notes"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

export function mapVacationRow(row: SourceRow): VacationInsert {
  return {
    id: required(row, "id"),
    employeeId: required(row, "employee_id"),
    year: requiredInt(row, "year"),
    startDate: requiredDate(row, "start_date"),
    endDate: requiredDate(row, "end_date"),
    days: numericOr(row, "days", "1"),
    destination: text(row, "destination"),
    notes: text(row, "notes"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

export function mapEntitlementRow(row: SourceRow): EntitlementInsert {
  return {
    id: required(row, "id"),
    employeeId: required(row, "employee_id"),
    year: requiredInt(row, "year"),
    entitledDays: numericOr(row, "entitled_days", "15"),
    createdAt: timestamp(row, "created_at"),
  };
}

export function mapHolidayRow(row: SourceRow): HolidayInsert {
  return {
    date: requiredDate(row, "date"),
    name: required(row, "name"),
    year: requiredInt(row, "year"),
    source: textOr(row, "source", "api"),
    createdAt: timestamp(row, "created_at"),
  };
}

export function mapPayrollPeriodRow(row: SourceRow): PayrollPeriodInsert {
  return {
    id: required(row, "id"),
    employeeId: required(row, "employee_id"),
    periodKey: required(row, "period_key"),
    baseDays: numericOr(row, "base_days", "15"),
    notes: text(row, "notes"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

export function mapAppSettingRow(row: SourceRow): AppSettingInsert {
  const value = row.value;
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`Row without value: ${JSON.stringify(row)}`);
  return {
    key: required(row, "key"),
    value: value as Record<string, unknown>,
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

export function mapDocumentTemplateRow(row: SourceRow): DocumentTemplateInsert {
  return {
    id: required(row, "id"),
    name: required(row, "name"),
    category: textOr(row, "category", "general"),
    description: text(row, "description"),
    filePath: text(row, "file_path"),
    body: textOr(row, "body", ""),
    companyId: text(row, "company_id"),
    createdAt: timestamp(row, "created_at"),
    updatedAt: timestamp(row, "updated_at"),
  };
}

/** The template and the employee may have been deleted since: their links stay null, the copied names stay. */
export function mapGeneratedDocumentRow(row: SourceRow): GeneratedDocumentInsert {
  return {
    id: required(row, "id"),
    templateId: text(row, "template_id"),
    templateName: required(row, "template_name"),
    employeeId: text(row, "employee_id"),
    employeeName: required(row, "employee_name"),
    companyName: text(row, "company_name"),
    content: required(row, "content"),
    createdAt: timestamp(row, "created_at"),
  };
}

/**
 * A signing link. The id and the token are kept so the links already sent keep working; the legacy author is
 * a Supabase auth id with no counterpart here (`createdBy` stays null). The legacy app ignored the `kind`
 * column and read `data.__kind`: here `kind` is the single source of truth, taken from `data.__kind` when
 * it is there (the value the app really used) and from the column otherwise, and `__kind` is removed from `data`.
 */
export function mapSharedDocumentRow(row: SourceRow): SharedDocumentInsert {
  const data = row.data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error(`Row without data: ${JSON.stringify(row).slice(0, 200)}`);
  const signedAt = row.signed_at === undefined || row.signed_at === null ? null : timestamp(row, "signed_at");
  return {
    id: required(row, "id"),
    token: required(row, "token"),
    employeeId: text(row, "employee_id"),
    employeeName: required(row, "employee_name"),
    kind: legacyKindOf(data, text(row, "kind")),
    data: stripKind(data as Record<string, unknown>),
    logoPath: text(row, "logo_path"),
    firma: text(row, "firma"),
    signedAt,
    createdBy: null,
    createdAt: timestamp(row, "created_at"),
  };
}
