/**
 * Imports the HR data (companies, employees, terminations and import batches) from the legacy HR app's JSON export.
 *
 *   npx tsx scripts/import-hr-foundation.ts [data-folder]
 *
 * The folder must hold `companies.json`, `employees.json`, `terminations.json` and
 * `import_batches.json` (default: the 2026-12-12 export under
 * C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/data). Writes to the database in
 * DATABASE_URL, in one transaction, keeping the source ids. Rows whose id already exists are left
 * untouched (ON CONFLICT (id) DO NOTHING), so it can be rerun for the final cutover. Logo paths are
 * stored as they were: the files move in a later step. Prints source vs database counts per table.
 */
import "../src/db/load-env";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { count } from "drizzle-orm";
import { mapCompanyRow, mapEmployeeRow, mapImportBatchRow, mapTerminationRow } from "../src/modules/human-resources/domain/hr-import";

const DEFAULT_FOLDER = "C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/data";
const USAGE = "Usage: npx tsx scripts/import-hr-foundation.ts [data-folder]";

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

  // Loaded here, not at the top, so `--help` and a wrong path never need the database.
  const { db, schema } = await import("../src/db");

  await db.transaction(async (tx) => {
    // Parents first: employees reference companies and terminations reference employees.
    if (companyRows.length > 0) await tx.insert(schema.companies).values(companyRows).onConflictDoNothing({ target: schema.companies.id });
    if (employeeRows.length > 0) await tx.insert(schema.employees).values(employeeRows).onConflictDoNothing({ target: schema.employees.id });
    if (terminationRows.length > 0) await tx.insert(schema.terminations).values(terminationRows).onConflictDoNothing({ target: schema.terminations.id });
    if (batchRows.length > 0) await tx.insert(schema.importBatches).values(batchRows).onConflictDoNothing({ target: schema.importBatches.id });
  });

  const [[companies], [employees], [terminations], [batches]] = await Promise.all([
    db.select({ n: count() }).from(schema.companies),
    db.select({ n: count() }).from(schema.employees),
    db.select({ n: count() }).from(schema.terminations),
    db.select({ n: count() }).from(schema.importBatches),
  ]);
  // The database may hold more than the source once the app is in use: the check is `database >= source`.
  console.log(`companies: source ${companyRows.length}, database ${companies.n}`);
  console.log(`employees: source ${employeeRows.length}, database ${employees.n}`);
  console.log(`terminations: source ${terminationRows.length}, database ${terminations.n}`);
  console.log(`import_batches: source ${batchRows.length}, database ${batches.n}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
