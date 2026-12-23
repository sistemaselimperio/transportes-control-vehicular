/**
 * Human-resources tables, isolated in the `recursos_humanos` schema of the shared Supabase project.
 * Migrated from the legacy HR app; ids are kept as they were there. Same conventions as `schema.ts`:
 * calendar dates are `date` columns read as "YYYY-MM-DD" strings.
 */
import { boolean, date, index, integer, jsonb, numeric, pgSchema, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./schema";

export const recursosHumanos = pgSchema("recursos_humanos");

/** The legal entities that employ people (and sign their documents). */
export const companies = recursosHumanos.table("companies", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().unique(),
  nit: text(),
  /** Object path of the company logo in storage (files move in a later step). */
  logoPath: text("logo_path"),
  logoName: text("logo_name"),
  /** Employer data the letters of the special documents print (addressee, address, city of the date line). */
  legalRepresentative: text("legal_representative"),
  address: text(),
  city: text(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const employees = recursosHumanos.table(
  "employees",
  {
    id: uuid().primaryKey().defaultRandom(),
    cedula: text().notNull().unique(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    /** "cc" (cédula de ciudadanía) or "ppt" (Permiso por Protección Temporal). */
    idType: text("id_type").notNull().default("cc"),
    /** "hombre" or "mujer", for the wording of the documents; null = not registered. */
    gender: text().$type<"hombre" | "mujer">(),
    idIssuePlace: text("id_issue_place"),
    email: text(),
    phone: text(),
    landline: text(),
    address: text(),
    municipality: text(),
    position: text(),
    workLocation: text("work_location"),
    workSchedule: text("work_schedule").default("6:00am - 4:00pm"),
    folderNumber: text("folder_number"),
    /** "fijo" or "indefinido". */
    contractType: text("contract_type").notNull().default("fijo"),
    contractEndDate: date("contract_end_date", { mode: "string" }),
    contractNote: text("contract_note"),
    hireDate: date("hire_date", { mode: "string" }),
    // Informational only (e.g. a renewed contract): no calculation reads it.
    contractStartDate: date("contract_start_date", { mode: "string" }),
    exitDate: date("exit_date", { mode: "string" }),
    /** "activo" or "retirado". */
    status: text().notNull().default("activo"),
    hasMedicalExam: boolean("has_medical_exam").notNull().default(false),
    medicalExamDate: date("medical_exam_date", { mode: "string" }),
    eps: text(),
    arl: text(),
    pensionFund: text("pension_fund"),
    severanceFund: text("severance_fund"),
    compensationFund: text("compensation_fund"),
    bankName: text("bank_name"),
    bankAccountType: text("bank_account_type"),
    bankAccountNumber: text("bank_account_number"),
    contact1Name: text("contact1_name"),
    contact1Phone: text("contact1_phone"),
    contact1Relationship: text("contact1_relationship"),
    contact2Name: text("contact2_name"),
    contact2Phone: text("contact2_phone"),
    contact2Relationship: text("contact2_relationship"),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set by the app on every update (the legacy database used a trigger). */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("employees_status_idx").on(t.status), index("employees_company_idx").on(t.companyId)],
);

/** A retirement of an employee (the employee row itself carries the current status and exit date). */
export const terminations = recursosHumanos.table(
  "terminations",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    /** "vencimiento", "renuncia" or "justa_causa". */
    type: text().notNull().default("vencimiento"),
    exitDate: date("exit_date", { mode: "string" }).notNull(),
    reason: text(),
    settlementPaid: boolean("settlement_paid").notNull().default(false),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set by the app on every update (the legacy database used a trigger). */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("terminations_employee_idx").on(t.employeeId)],
);

/** One row per Excel import of employees, with its counts and the first problems found. */
export const importBatches = recursosHumanos.table("import_batches", {
  id: uuid().primaryKey().defaultRandom(),
  fileName: text("file_name").notNull(),
  totalRows: integer("total_rows").notNull().default(0),
  createdCount: integer("created_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  errors: jsonb().$type<Array<{ sheet: string; rowNumber: number; message: string }>>().notNull().default([]),
  /** The signed-in user who ran it; null for the batches imported from the legacy app (its users were Supabase auth ids). */
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Employee novelties. They mirror the legacy tables: `numeric` day counts come back as strings from
 * node-postgres (the app converts them to numbers), and `updated_at` is set by the app on every update.
 */

/** A medical incapacity (general illness or work accident), with an optional certificate file. */
export const incapacities = recursosHumanos.table(
  "incapacities",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    /** "general" or "laboral". */
    type: text().notNull().default("general"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    /** Object path of the certificate in the files bucket. */
    certificatePath: text("certificate_path"),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("incapacities_employee_idx").on(t.employeeId)],
);

/** A leave: unpaid ("sin_pago") or discounted from the vacation balance ("vacaciones"). */
export const leaves = recursosHumanos.table(
  "leaves",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    type: text().notNull().default("sin_pago"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    days: numeric({ precision: 5, scale: 1 }).notNull().default("1"),
    reason: text().notNull().default(""),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("leaves_employee_idx").on(t.employeeId)],
);

/** A license: maternity, paternity, bereavement, domestic calamity (paid) or unpaid. */
export const licenses = recursosHumanos.table("licenses", {
  id: uuid().primaryKey().defaultRandom(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  type: text().notNull().default("maternidad"),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  days: numeric().notNull().default("1"),
  reason: text().notNull().default(""),
  notes: text(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A vacation period actually taken. */
export const vacations = recursosHumanos.table(
  "vacations",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    days: numeric().notNull().default("1"),
    destination: text(),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("vacations_employee_idx").on(t.employeeId)],
);

/** The stored vacation entitlement of one employee and year (the current year is computed, not read from here). */
export const vacationEntitlements = recursosHumanos.table(
  "vacation_entitlements",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    entitledDays: numeric("entitled_days", { precision: 5, scale: 1 }).notNull().default("15"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("vacation_entitlements_employee_id_year_unique").on(t.employeeId, t.year)],
);

/** Public holidays, keyed by day. They come from the Nager.Date API and are never invented offline. */
export const holidays = recursosHumanos.table("holidays", {
  date: date({ mode: "string" }).primaryKey(),
  name: text().notNull(),
  year: integer().notNull(),
  source: text().notNull().default("api"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A manual override of the base days of one quincena ("YYYY-MM-Q1" or "-Q2") of an employee. */
export const payrollPeriods = recursosHumanos.table(
  "payroll_periods",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(),
    baseDays: numeric("base_days", { precision: 5, scale: 1 }).notNull().default("15"),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("payroll_periods_employee_id_period_key_unique").on(t.employeeId, t.periodKey)],
);

/** Settings of the HR section, one JSON value per key (today only `islero_logo` = `{ path, name }`). */
export const appSettings = recursosHumanos.table("app_settings", {
  key: text().primaryKey(),
  value: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set by the app on every update (the legacy database used a trigger). */
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Document templates of the documents page. A template with an empty `body` is a "special" one
 * (liquidation, payroll, ...) or an old placeholder: the screen then falls back to the built-in text of its category.
 * `description` and `file_path` are columns of the legacy table that no screen uses any more.
 */
export const documentTemplates = recursosHumanos.table("document_templates", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  category: text().notNull().default("general"),
  description: text(),
  filePath: text("file_path"),
  body: text().notNull().default(""),
  /** Null = the template serves employees of any company. */
  companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set by the app on every update (the legacy database used a trigger). */
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row per generated PDF: a plain-text copy of the document, kept as history (names are copied so they survive deletions). */
export const generatedDocuments = recursosHumanos.table("generated_documents", {
  id: uuid().primaryKey().defaultRandom(),
  templateId: uuid("template_id").references(() => documentTemplates.id, { onDelete: "set null" }),
  templateName: text("template_name").notNull(),
  employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
  employeeName: text("employee_name").notNull(),
  companyName: text("company_name"),
  content: text().notNull(),
  /** Key of the special document (liquidación, dotación...) it was generated from; null for a plain text document or a row saved before snapshots existed. */
  kind: text(),
  /** What rebuilds the PDF as it came out: `{ input, logoRef }` of a special document, `{ logoRef }` of a text one. Null on rows saved before snapshots existed. */
  data: jsonb().$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set when the row was edited after it was generated (a liquidation rewritten from the history). */
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  /** The signed-in user who last edited it. */
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

/**
 * A document shared by link so the worker signs it. `kind` is the single source of truth of the document type
 * (the legacy app kept it inside `data.__kind` and ignored this column). `token` is the public handle of the link.
 */
export const sharedLiquidations = recursosHumanos.table("shared_liquidaciones", {
  id: uuid().primaryKey().defaultRandom(),
  token: uuid().notNull().unique().defaultRandom(),
  employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
  employeeName: text("employee_name").notNull(),
  kind: text().notNull().default("liquidacion"),
  /** What `pack` of the document type saved: `{ input }` (and `{ calc }` for a liquidation). */
  data: jsonb().$type<Record<string, unknown>>().notNull(),
  /** Object path of the logo of the document at the time it was shared. */
  logoPath: text("logo_path"),
  /** PNG data URL of the worker's signature. */
  firma: text(),
  signedAt: timestamp("signed_at", { withTimezone: true }),
  /** The signed-in user who shared it; null for the links imported from the legacy app (its users were Supabase auth ids). */
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** When an expired link was renewed (same token, another hour); the link works until this (or `createdAt`) plus the TTL. */
  linkRenewedAt: timestamp("link_renewed_at", { withTimezone: true }),
});
