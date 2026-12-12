/**
 * Moves the incapacity certificates of the legacy HR app into this app's private files bucket.
 *
 *   npx tsx scripts/import-hr-files.ts [certificates-folder]
 *
 * The folder holds `<employee id>/<file>` (default: the 2026-12-12 backup under
 * C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/storage/certificados). Each file is
 * uploaded to `rrhh/certificados/<employee id>/<file>` with SUPABASE_SERVICE_ROLE_KEY, and the
 * `certificate_path` of the incapacity that pointed at it is rewritten to the new path. Only rows whose
 * file exists in the backup are touched; rows already under `rrhh/certificados/` are skipped, so the
 * script can be rerun. A file already in the bucket is not overwritten. Prints a count per outcome.
 */
import "../src/db/load-env";

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { and, eq, isNotNull, not, like } from "drizzle-orm";
import { CERTIFICATE_PREFIX } from "../src/modules/human-resources/application/novelty-commands";
import { sniffFileKind } from "../src/modules/shared/domain/file-kind";

const DEFAULT_FOLDER = "C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/storage/certificados";
const USAGE = "Usage: npx tsx scripts/import-hr-files.ts [certificates-folder]";

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(USAGE);
    process.exit(0);
  }
  const folder = args.find((a) => !a.startsWith("--")) ?? DEFAULT_FOLDER;
  // The folder is read before touching the database or the bucket.
  const available = new Set<string>();
  for (const employee of await readdir(folder, { withFileTypes: true })) {
    if (!employee.isDirectory()) continue;
    for (const file of await readdir(path.join(folder, employee.name))) available.add(`${employee.name}/${file}`);
  }

  // Loaded here, not at the top, so `--help` and a wrong path never need the database or the bucket.
  const { db, schema } = await import("../src/db");
  const { supabaseFileStorage } = await import("../src/modules/documents/infrastructure/supabase-file-storage");

  const rows = await db
    .select({ id: schema.incapacities.id, path: schema.incapacities.certificatePath })
    .from(schema.incapacities)
    .where(and(isNotNull(schema.incapacities.certificatePath), not(like(schema.incapacities.certificatePath, `${CERTIFICATE_PREFIX}/%`))));

  const result = { migrated: 0, alreadyInBucket: 0, missingFile: 0, unreadable: 0 };
  for (const row of rows) {
    const oldPath = row.path;
    if (!oldPath || !available.has(oldPath)) {
      result.missingFile++;
      console.warn(`incapacity ${row.id}: no file in the backup for its certificate; left as it was`);
      continue;
    }
    const data = await readFile(path.join(folder, ...oldPath.split("/")));
    const kind = sniffFileKind(data);
    if (!kind) {
      result.unreadable++;
      console.warn(`incapacity ${row.id}: the certificate is not a PDF or image; left as it was`);
      continue;
    }
    const newPath = `${CERTIFICATE_PREFIX}/${oldPath}`;
    try {
      await supabaseFileStorage.put(newPath, data, kind.mimeType);
    } catch (error) {
      // upsert is off: a file already there (an interrupted earlier run) is reused, anything else aborts.
      const message = error instanceof Error ? error.message : String(error);
      if (!/already exists|Duplicate/i.test(message)) throw error;
      result.alreadyInBucket++;
    }
    await db.update(schema.incapacities).set({ certificatePath: newPath, updatedAt: new Date() }).where(eq(schema.incapacities.id, row.id));
    result.migrated++;
  }

  console.log(`certificates to move: ${rows.length}`);
  console.log(`moved: ${result.migrated} (of which already in the bucket: ${result.alreadyInBucket})`);
  console.log(`missing in the backup: ${result.missingFile}`);
  console.log(`not a PDF or image: ${result.unreadable}`);
  process.exit(result.missingFile + result.unreadable > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
