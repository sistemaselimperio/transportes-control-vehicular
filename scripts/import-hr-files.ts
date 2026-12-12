/**
 * Moves the files of the legacy HR app into this app's private files bucket: the incapacity
 * certificates and the logos (of the companies and the islero one).
 *
 *   npx tsx scripts/import-hr-files.ts [certificates-folder] [--logos=<logos-folder>]
 *
 * The certificates folder holds `<employee id>/<file>` (default: the 2026-12-12 backup under
 * C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/storage/certificados). Each file is
 * uploaded to `rrhh/certificados/<employee id>/<file>` with SUPABASE_SERVICE_ROLE_KEY, and the
 * `certificate_path` of the incapacity that pointed at it is rewritten to the new path.
 *
 * The logos folder holds `<company id>/<file>` and `isleros/<file>` (default: `.../storage/logos` of the
 * same backup). Each file is uploaded to `rrhh/logos/<same path>`, and `companies.logo_path` or the
 * path of the `islero_logo` setting is rewritten.
 *
 * Only rows whose file exists in the backup are touched (the others are reported and left as they
 * were); rows already under their new prefix are skipped, so the script can be rerun. A file already in
 * the bucket is not overwritten. Prints a count per outcome; exits 1 when something was missing.
 */
import "../src/db/load-env";

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { and, eq, isNotNull, not, like } from "drizzle-orm";
import { CERTIFICATE_PREFIX } from "../src/modules/human-resources/application/novelty-commands";
import { ISLERO_LOGO_KEY, LOGO_PREFIX, legacyLogoTarget, parseStoredLogo, sniffLogo } from "../src/modules/human-resources/domain/company";
import { sniffFileKind } from "../src/modules/shared/domain/file-kind";

const DEFAULT_FOLDER = "C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/storage/certificados";
const DEFAULT_LOGOS_FOLDER = "C:/Users/Admin/Documents/Dev/backups-transportes/rrhh-2026-12-12/storage/logos";
const USAGE = "Usage: npx tsx scripts/import-hr-files.ts [certificates-folder] [--logos=<logos-folder>]";

/** The `<folder>/<file>` entries of the sub-folders of `folder`. */
async function listFiles(folder: string): Promise<Set<string>> {
  const available = new Set<string>();
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of await readdir(path.join(folder, entry.name))) available.add(`${entry.name}/${file}`);
  }
  return available;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(USAGE);
    process.exit(0);
  }
  const folder = args.find((a) => !a.startsWith("--")) ?? DEFAULT_FOLDER;
  const logosFolder = args.find((a) => a.startsWith("--logos="))?.slice("--logos=".length) ?? DEFAULT_LOGOS_FOLDER;
  // The folders are read before touching the database or the bucket.
  const available = await listFiles(folder);
  const availableLogos = await listFiles(logosFolder);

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

  // ------------------------------------ logos ------------------------------------
  const logoResult = { migrated: 0, alreadyInBucket: 0, missingFile: 0, unreadable: 0 };

  /** Uploads one legacy logo; the new path when the row can be rewritten, null when it must stay as it was. */
  async function moveLogo(label: string, oldPath: string): Promise<string | null> {
    const newPath = legacyLogoTarget(oldPath);
    if (newPath === null) return null;
    if (!availableLogos.has(oldPath)) {
      logoResult.missingFile++;
      console.warn(`${label}: no file in the backup for its logo (${oldPath}); left as it was`);
      return null;
    }
    const data = await readFile(path.join(logosFolder, ...oldPath.split("/")));
    const kind = sniffLogo(data);
    if (!kind) {
      logoResult.unreadable++;
      console.warn(`${label}: the logo is not a PNG, JPG or PDF; left as it was`);
      return null;
    }
    try {
      await supabaseFileStorage.put(newPath, data, kind.mimeType);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/already exists|Duplicate/i.test(message)) throw error;
      logoResult.alreadyInBucket++;
    }
    logoResult.migrated++;
    return newPath;
  }

  const logoRows = await db
    .select({ id: schema.companies.id, name: schema.companies.name, path: schema.companies.logoPath })
    .from(schema.companies)
    .where(and(isNotNull(schema.companies.logoPath), not(like(schema.companies.logoPath, `${LOGO_PREFIX}/%`))));
  for (const row of logoRows) {
    const newPath = row.path ? await moveLogo(`company ${row.id}`, row.path) : null;
    if (newPath) await db.update(schema.companies).set({ logoPath: newPath }).where(eq(schema.companies.id, row.id));
  }

  const [setting] = await db.select({ value: schema.appSettings.value }).from(schema.appSettings).where(eq(schema.appSettings.key, ISLERO_LOGO_KEY)).limit(1);
  const islero = setting ? parseStoredLogo(setting.value) : null;
  let isleroMoved = 0;
  if (islero) {
    const newPath = await moveLogo("islero logo", islero.path);
    if (newPath) {
      await db
        .update(schema.appSettings)
        .set({ value: { path: newPath, name: islero.name }, updatedAt: new Date() })
        .where(eq(schema.appSettings.key, ISLERO_LOGO_KEY));
      isleroMoved = 1;
    }
  }

  console.log(`company logos to move: ${logoRows.length}, plus the islero logo: ${islero ? "yes" : "none"}`);
  console.log(`logos moved: ${logoResult.migrated} (of which already in the bucket: ${logoResult.alreadyInBucket}; islero: ${isleroMoved})`);
  console.log(`logos missing in the backup: ${logoResult.missingFile}`);
  console.log(`logos not a PNG, JPG or PDF: ${logoResult.unreadable}`);
  process.exit(result.missingFile + result.unreadable + logoResult.missingFile + logoResult.unreadable > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
