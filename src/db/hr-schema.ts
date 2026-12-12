/**
 * Human-resources tables, isolated in the `recursos_humanos` schema of the shared Supabase project.
 * Migrated from the legacy HR app; ids are kept as they were there. Same conventions as `schema.ts`:
 * calendar dates are `date` columns read as "YYYY-MM-DD" strings.
 */
import { boolean, date, index, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const recursosHumanos = pgSchema("recursos_humanos");

/** The legal entities that employ people (and sign their documents). */
export const companies = recursosHumanos.table("companies", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().unique(),
  nit: text(),
  /** Object path of the company logo in storage (files move in a later step). */
  logoPath: text("logo_path"),
  logoName: text("logo_name"),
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
