/**
 * Idempotent seed: owners, vehicle classes and the
 * users (rocio: admin, yellow theme; leidy: staff, sky theme; gabriella: assistant, yellow theme;
 * superadmin: superadmin, yellow theme; sandra: dispatcher, esperanza: loader, sky theme;
 * yolima: hr, sky theme, human resources only).
 * Run with `npm run db:seed` (each user needs its password variable, SEED_ADMIN_PASSWORD,
 * SEED_LEIDY_PASSWORD, SEED_GABRIELLA_PASSWORD, SEED_SUPERADMIN_PASSWORD, SEED_SANDRA_PASSWORD,
 * SEED_ESPERANZA_PASSWORD or SEED_YOLIMA_PASSWORD; a user without one is skipped).
 */
import "./load-env";

import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "./index";
import type { Theme } from "../lib/theme";

const OWNERS = [
  { name: "Transportes El Imperio", documentNumber: "901838598", group: "IMPERIO" },
  { name: "Fabián Páez", documentNumber: "74439231", group: "PAEZ" },
] as const;

const MONTHS = 2; // observed date interval for all motorized classes
const CLASSES = [
  { name: "Automóvil", oilIntervalKm: 5000, oilIntervalMonths: MONTHS },
  { name: "Campero", oilIntervalKm: 7000, oilIntervalMonths: MONTHS },
  { name: "Camioneta", oilIntervalKm: 7000, oilIntervalMonths: MONTHS },
  { name: "Camión", oilIntervalKm: 7000, oilIntervalMonths: MONTHS },
  { name: "Tractocamión", oilIntervalKm: 20000, oilIntervalMonths: MONTHS },
  { name: "Turbo", oilIntervalKm: 7000, oilIntervalMonths: MONTHS },
  { name: "Motocicleta", oilIntervalKm: 3000, oilIntervalMonths: MONTHS },
  { name: "Motocarro", oilIntervalKm: 3000, oilIntervalMonths: MONTHS },
  { name: "Tractor", oilIntervalKm: 5000, oilIntervalMonths: MONTHS },
  {
    name: "Remolque",
    oilIntervalKm: null,
    oilIntervalMonths: null,
    documentsDefaultNotApplicable: true,
  },
  // Machines and equipment without a plate: identified by an internal code ("MON-LIU1").
  // They run by hours, not km, so they have no km-based oil interval.
  { name: "Cargador", oilIntervalKm: null, oilIntervalMonths: null, documentsDefaultNotApplicable: true },
  { name: "Montacargas", oilIntervalKm: null, oilIntervalMonths: null, documentsDefaultNotApplicable: true },
  { name: "Equipo", oilIntervalKm: null, oilIntervalMonths: null, documentsDefaultNotApplicable: true },
] as const;

async function seedOwners() {
  const existing = await db.select().from(schema.owners);
  for (const owner of OWNERS) {
    if (!existing.some((o) => o.name === owner.name)) {
      await db.insert(schema.owners).values(owner);
    }
  }
}

async function seedClasses() {
  for (const cls of CLASSES) {
    await db
      .insert(schema.vehicleClasses)
      .values(cls)
      .onConflictDoNothing({ target: schema.vehicleClasses.name });
  }
}

async function seedUser(user: {
  username: string;
  name: string;
  role: "admin" | "staff" | "assistant" | "superadmin" | "dispatcher" | "loader" | "hr";
  theme: Theme;
  /** Sees the petty-cash ledgers (caja menor). */
  hasPettyCash?: boolean;
  /** Sees the cotero payments (pagos a coteros). */
  hasCoteroPayments?: boolean;
  /** Sees the daily cash box (caja diaria). */
  hasDailyCash?: boolean;
  /** Sees the human-resources section (recursos humanos). */
  hasHumanResources?: boolean;
  /** Username of the owner whose daily cash boxes this user may only read. */
  dailyCashMemberOfUsername?: string;
  /** Administers the enturnamientos (jornadas, window, order, any turn). */
  canAdminTurns?: boolean;
  /** Enturns vehicles while a jornada window is open. */
  canEnturn?: boolean;
  passwordVar: string;
}) {
  const password = process.env[user.passwordVar];
  if (!password) {
    console.warn(`${user.passwordVar} not set: skipping user '${user.username}'.`);
    return;
  }
  const [existing] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.username, user.username));
  let dailyCashMemberOf: string | null = null;
  if (user.dailyCashMemberOfUsername) {
    const [owner] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.username, user.dailyCashMemberOfUsername));
    if (!owner) console.warn(`Owner '${user.dailyCashMemberOfUsername}' not found: '${user.username}' will not view their daily cash.`);
    dailyCashMemberOf = owner?.id ?? null;
  }
  if (existing) {
    console.log(`User '${user.username}' already exists.`);
    if (user.hasPettyCash) {
      await db.update(schema.user).set({ hasPettyCash: true }).where(eq(schema.user.id, existing.id));
    }
    if (user.hasCoteroPayments) {
      await db.update(schema.user).set({ hasCoteroPayments: true }).where(eq(schema.user.id, existing.id));
    }
    if (user.hasDailyCash) {
      await db.update(schema.user).set({ hasDailyCash: true }).where(eq(schema.user.id, existing.id));
    }
    if (user.hasHumanResources) {
      await db.update(schema.user).set({ hasHumanResources: true }).where(eq(schema.user.id, existing.id));
    }
    if (dailyCashMemberOf) {
      await db.update(schema.user).set({ dailyCashMemberOf }).where(eq(schema.user.id, existing.id));
    }
    if (user.canAdminTurns) {
      await db.update(schema.user).set({ canAdminTurns: true }).where(eq(schema.user.id, existing.id));
    }
    if (user.canEnturn) {
      await db.update(schema.user).set({ canEnturn: true }).where(eq(schema.user.id, existing.id));
    }
    return;
  }
  const id = crypto.randomUUID();
  await db.insert(schema.user).values({
    id,
    name: user.name,
    email: `${user.username}@transportes.local`,
    emailVerified: true,
    username: user.username,
    displayUsername: user.username,
    role: user.role,
    theme: user.theme,
    hasPettyCash: user.hasPettyCash ?? false,
    hasCoteroPayments: user.hasCoteroPayments ?? false,
    hasDailyCash: user.hasDailyCash ?? false,
    hasHumanResources: user.hasHumanResources ?? false,
    dailyCashMemberOf,
    canAdminTurns: user.canAdminTurns ?? false,
    canEnturn: user.canEnturn ?? false,
  });
  await db.insert(schema.account).values({
    id: crypto.randomUUID(),
    accountId: id,
    providerId: "credential",
    userId: id,
    password: await hashPassword(password),
  });
  console.log(`User '${user.username}' (${user.role}) created.`);
}

const seedAdmin = () =>
  seedUser({ username: "rocio", name: "Rocío", role: "admin", theme: "yellow", hasPettyCash: true, canEnturn: true, passwordVar: "SEED_ADMIN_PASSWORD" });
const seedLeidy = () =>
  seedUser({ username: "leidy", name: "Leidy", role: "staff", theme: "sky", hasCoteroPayments: true, hasDailyCash: true, canAdminTurns: true, passwordVar: "SEED_LEIDY_PASSWORD" });
const seedGabriella = () =>
  seedUser({ username: "gabriella", name: "Gabriella", role: "assistant", theme: "yellow", hasCoteroPayments: true, dailyCashMemberOfUsername: "leidy", passwordVar: "SEED_GABRIELLA_PASSWORD" });

const seedSuperadmin = () =>
  seedUser({ username: "superadmin", name: "Administrador", role: "superadmin", theme: "yellow", passwordVar: "SEED_SUPERADMIN_PASSWORD" });
const seedSandra = () =>
  seedUser({ username: "sandra", name: "Sandra", role: "dispatcher", theme: "sky", passwordVar: "SEED_SANDRA_PASSWORD" });
const seedEsperanza = () =>
  seedUser({ username: "esperanza", name: "Esperanza", role: "loader", theme: "sky", passwordVar: "SEED_ESPERANZA_PASSWORD" });
const seedYolima = () =>
  seedUser({ username: "yolima", name: "Yolima", role: "hr", theme: "sky", hasHumanResources: true, passwordVar: "SEED_YOLIMA_PASSWORD" });

async function main() {
  await seedOwners();
  await seedClasses();
  await seedAdmin();
  await seedLeidy();
  await seedGabriella();
  await seedSuperadmin();
  await seedSandra();
  await seedEsperanza();
  await seedYolima();
  console.log("Seed complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
