/**
 * Imports the HR data (companies, employees, terminations, novelties, holidays, import batches, app settings, document templates, generated documents and shared signing links) from the legacy HR app's JSON export.
 *
 *   npx tsx scripts/import-hr-foundation.ts [data-folder]
 *
 * The folder must hold `companies.json`, `employees.json`, `terminations.json` and
 * `import_batches.json` plus the novelty files, `holidays.json`, `app_settings.json`, `document_templates.json`, `generated_documents.json` and
 * `shared_liquidaciones.json` (default: the 2026-12-12 export under
 * C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/data). Writes to the database in
 * DATABASE_URL, in one transaction, keeping the source ids. Rows whose id already exists are left
 * untouched (ON CONFLICT (id) DO NOTHING), so it can be rerun for the final cutover. Logo paths are
 * stored as they were (`created_by` of the shared links is dropped: those ids are legacy auth users): `import-hr-files` moves the files and rewrites them. Prints source vs database counts per table.
 */
import "../src/db/load-env";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { count } from "drizzle-orm";
import {
  mapAppSettingRow,
  mapCompanyRow,
  mapDocumentTemplateRow,
  mapEmployeeRow,
  mapEntitlementRow,
  mapGeneratedDocumentRow,
  mapHolidayRow,
  mapImportBatchRow,
  mapIncapacityRow,
  mapLeaveRow,
  mapLicenseRow,
  mapPayrollPeriodRow,
  mapSharedDocumentRow,
  mapTerminationRow,
  mapVacationRow,
} from "../src/modules/human-resources/domain/hr-import";

const DEFAULT_FOLDER = "C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/data";
const USAGE = "Usage: npx tsx scripts/import-hr-foundation.ts [data-folder]";
/** Rows per INSERT, well below the 65535 parameters of one statement. */
const CHUNK = 500;

async function readRows(folder: string, file: string): Promise<Record<string, unknown>[]> {
  const parsed: unknown = JSON.parse(await readFile(path.join(folder, file), "utf8"));
  if (!Array.isArray(parsed)) throw new Error(`${file} does not hold an array of rows.`);
  return parsed as Record<string, unknown>[];
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(USAGE);
    process.exit(0);
  }
  const folder = args.find((a) => !a.startsWith("--")) ?? DEFAULT_FOLDER;

  // Mapped before touching the database: a bad row aborts the whole run.
  const companyRows = (await readRows(folder, "companies.json")).map(mapCompanyRow);
  const employeeRows = (await readRows(folder, "employees.json")).map(mapEmployeeRow);
  const terminationRows = (await readRows(folder, "terminations.json")).map(mapTerminationRow);
  // Legacy authors were Supabase auth ids with no user here: the mapper leaves `createdBy` null.
  const batchRows = (await readRows(folder, "import_batches.json")).map(mapImportBatchRow);
  const incapacityRows = (await readRows(folder, "incapacities.json")).map(mapIncapacityRow);
  const leaveRows = (await readRows(folder, "leaves.json")).map(mapLeaveRow);
  const licenseRows = (await readRows(folder, "licenses.json")).map(mapLicenseRow);
  const vacationRows = (await readRows(folder, "vacations.json")).map(mapVacationRow);
  const entitlementRows = (await readRows(folder, "vacation_entitlements.json")).map(mapEntitlementRow);
  const holidayRows = (await readRows(folder, "holidays.json")).map(mapHolidayRow);
  const payrollRows = (await readRows(folder, "payroll_periods.json")).map(mapPayrollPeriodRow);
  const settingRows = (await readRows(folder, "app_settings.json")).map(mapAppSettingRow);
  const templateRows = (await readRows(folder, "document_templates.json")).map(mapDocumentTemplateRow);
  const generatedRows = (await readRows(folder, "generated_documents.json")).map(mapGeneratedDocumentRow);
  const sharedRows = (await readRows(folder, "shared_liquidaciones.json")).map(mapSharedDocumentRow);

  // Loaded here, not at the top, so `--help` and a wrong path never need the database.
  const { db, schema } = await import("../src/db");

  await db.transaction(async (tx) => {
    // Parents first: employees reference companies, and every novelty and termination references employees.
    // A bare ON CONFLICT DO NOTHING also skips rows that clash on a natural key (an entitlement of the same
    // employee and year, a base-days override of the same quincena) that the app created since.
    const insertAll = async <T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>) => {
      for (let i = 0; i < rows.length; i += CHUNK) await insert(rows.slice(i, i + CHUNK));
    };
    await insertAll(companyRows, (c) => tx.insert(schema.companies).values(c).onConflictDoNothing());
    await insertAll(employeeRows, (c) => tx.insert(schema.employees).values(c).onConflictDoNothing());
    await insertAll(terminationRows, (c) => tx.insert(schema.terminations).values(c).onConflictDoNothing());
    await insertAll(batchRows, (c) => tx.insert(schema.importBatches).values(c).onConflictDoNothing());
    await insertAll(incapacityRows, (c) => tx.insert(schema.incapacities).values(c).onConflictDoNothing());
    await insertAll(leaveRows, (c) => tx.insert(schema.leaves).values(c).onConflictDoNothing());
    await insertAll(licenseRows, (c) => tx.insert(schema.licenses).values(c).onConflictDoNothing());
    await insertAll(vacationRows, (c) => tx.insert(schema.vacations).values(c).onConflictDoNothing());
    await insertAll(entitlementRows, (c) => tx.insert(schema.vacationEntitlements).values(c).onConflictDoNothing());
    await insertAll(holidayRows, (c) => tx.insert(schema.holidays).values(c).onConflictDoNothing());
    await insertAll(payrollRows, (c) => tx.insert(schema.payrollPeriods).values(c).onConflictDoNothing());
    // Keyed by name, so a rerun never undoes a setting (nor a logo path rewritten by import-hr-files).
    await insertAll(settingRows, (c) => tx.insert(schema.appSettings).values(c).onConflictDoNothing());
    // Templates before the history that references them; both after companies and employees.
    await insertAll(templateRows, (c) => tx.insert(schema.documentTemplates).values(c).onConflictDoNothing());
    await insertAll(generatedRows, (c) => tx.insert(schema.generatedDocuments).values(c).onConflictDoNothing());
    await insertAll(sharedRows, (c) => tx.insert(schema.sharedLiquidations).values(c).onConflictDoNothing());
  });

  const tables = [
    ["companies", schema.companies, companyRows.length],
    ["employees", schema.employees, employeeRows.length],
    ["terminations", schema.terminations, terminationRows.length],
    ["import_batches", schema.importBatches, batchRows.length],
    ["incapacities", schema.incapacities, incapacityRows.length],
    ["leaves", schema.leaves, leaveRows.length],
    ["licenses", schema.licenses, licenseRows.length],
    ["vacations", schema.vacations, vacationRows.length],
    ["vacation_entitlements", schema.vacationEntitlements, entitlementRows.length],
    ["holidays", schema.holidays, holidayRows.length],
    ["payroll_periods", schema.payrollPeriods, payrollRows.length],
    ["app_settings", schema.appSettings, settingRows.length],
    ["document_templates", schema.documentTemplates, templateRows.length],
    ["generated_documents", schema.generatedDocuments, generatedRows.length],
    ["shared_liquidaciones", schema.sharedLiquidations, sharedRows.length],
  ] as const;
  // The database may hold more than the source once the app is in use: the check is `database >= source`.
  let short = 0;
  for (const [name, table, source] of tables) {
    const [{ n }] = await db.select({ n: count() }).from(table);
    if (n < source) short++;
    console.log(`${name}: source ${source}, database ${n}${n < source ? "  <-- FEWER than the source" : ""}`);
  }
  if (short > 0) {
    console.error(`${short} table(s) hold fewer rows than the source.`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
