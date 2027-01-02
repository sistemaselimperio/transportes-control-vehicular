/**
 * Who may do what. Pure policy, shared by the server (pages, actions, routes) and the UI.
 *
 * One matrix (`ACCESS`) decides everything. Per section a role has one of three levels:
 * `manage` (create, edit, delete and every other write), `read` (view only: write controls are
 * hidden and the server rejects the writes) or no entry (locked: the page redirects to `homePath`
 * and the sidebar shows the item disabled).
 *
 *   section        admin (Rocio)   staff (Leidy)   assistant (Gabriella)   superadmin   dispatcher (Sandra)   loader (Esperanza)
 *   today/Alertas  read            locked          locked                  manage       locked                  locked
 *   fleet          manage          read (+ driver) read (+ create/edit vehicles, driver and files; no delete, sell or transfer)   manage   locked                  locked
 *   drivers        manage          manage          manage                  manage       locked                  locked
 *   inspections    manage          read            read                    manage       locked                  locked
 *   logbook        manage          locked          manage                  manage       locked                  locked
 *   owners         manage          read            locked                  manage       locked                  locked
 *   sales          manage          locked          locked                  manage       locked                  locked
 *   clients        locked          locked          locked                  manage       manage                manage
 *   loads          locked          locked          locked                  manage       read                    manage
 *   orders         locked          locked          locked                  manage       manage                  read
 *
 * The superadmin manages every section, so it also passes every fine-grained fleet capability below.
 * The commercial sections belong to the superadmin and two commercial roles: the dispatcher (clients and
 * orders) and the loader (clients and loads). The dispatcher only reads loads and the loader only reads orders.
 *
 * Fleet writes are finer than the matrix: `canEditVehicles`, `canDeleteVehicles` and
 * `canManageVehicleFiles` and `canTransferVehicles` (sell, transfer owner) say who may do each one.
 * Changing a vehicle's driver (`canAssignDrivers`) is open to whoever manages drivers or edits vehicles.
 * Editing only a vehicle's capacity (`canEditVehicleCapacity`) is open to staff and to whoever edits vehicles.
 * Changing a vehicle's status, one or several (`canChangeVehicleStatus`), is open to the same.
 * Registering a vehicle's documents (SOAT, tecno, policies) and its tax (`canRenewVehicleDocuments`) is open to the same.
 *
 * The hr role (Yolima) has no transport section at all: she works only in human resources, which
 * is a flag (`hasHumanResources`), not a section. Her home is the HR dashboard (see `homePath`).
 *
 * The enturner role (Yohana) has no section either: she only works in the enturnamientos, which are
 * flags too (`canEnturn`, `canAdminTurns`). Her home is the enturnamientos page.
 *
 * The public pre-operational form (/preoperacional) is outside every section.
 */
export type Role = "admin" | "staff" | "assistant" | "superadmin" | "dispatcher" | "loader" | "hr" | "enturner";

export type Section =
  | "today"
  | "fleet"
  | "drivers"
  | "inspections"
  | "logbook"
  | "owners"
  | "sales"
  | "clients"
  | "loads"
  | "orders";

export type Access = "read" | "manage";

const ACCESS: Readonly<Record<Role, Readonly<Partial<Record<Section, Access>>>>> = {
  admin: {
    today: "read",
    fleet: "manage",
    drivers: "manage",
    inspections: "manage",
    logbook: "manage",
    owners: "manage",
    sales: "manage",
  },
  staff: {
    fleet: "read",
    drivers: "manage",
    inspections: "read",
    owners: "read",
  },
  assistant: {
    fleet: "read",
    drivers: "manage",
    inspections: "read",
    logbook: "manage",
  },
  superadmin: {
    today: "manage",
    fleet: "manage",
    drivers: "manage",
    inspections: "manage",
    logbook: "manage",
    owners: "manage",
    sales: "manage",
    clients: "manage",
    loads: "manage",
    orders: "manage",
  },
  dispatcher: {
    clients: "manage",
    loads: "read",
    orders: "manage",
  },
  loader: {
    clients: "manage",
    loads: "manage",
    orders: "read",
  },
  hr: {},
  enturner: {},
};

const SECTION_PATHS: ReadonlyArray<readonly [Section, string]> = [
  ["fleet", "/flota"],
  ["drivers", "/conductores"],
  ["inspections", "/preoperacionales"],
  ["inspections", "/parte-diario"],
  ["logbook", "/bitacora"],
  ["owners", "/propietarios"],
  ["sales", "/ventas"],
  ["clients", "/clientes"],
  ["loads", "/cargues"],
  ["orders", "/pedidos"],
];

/** Anything that is not exactly a known role is the least privileged one. */
export function parseRole(value: unknown): Role {
  return value === "admin" ||
    value === "assistant" ||
    value === "superadmin" ||
    value === "dispatcher" ||
    value === "loader" ||
    value === "hr" ||
    value === "enturner"
    ? value
    : "staff";
}

/** The role's level on a section, `null` when the section is locked for it. */
export function accessOf(role: Role, section: Section): Access | null {
  return ACCESS[role][section] ?? null;
}

/** Read or manage: the role may open the section's pages. */
export function canViewSection(role: Role, section: Section): boolean {
  return accessOf(role, section) !== null;
}

/** Create, edit, delete and every other write of a section. */
export function canManageSection(role: Role, section: Section): boolean {
  return accessOf(role, section) === "manage";
}

/** Change the kilograms per bag of the concentrate orders: whoever manages the orders. */
export function canSetKgPerBag(role: Role): boolean {
  return canManageSection(role, "orders");
}

/**
 * Mark orders as delivered (and undo it): whoever manages the orders or the loads. The loader gets it
 * without editing orders, since it only reads them.
 */
export function canDeliverOrders(role: Role): boolean {
  return canManageSection(role, "orders") || canManageSection(role, "loads");
}

/** Create, edit and delete drivers. */
export function canManageDrivers(role: Role): boolean {
  return canManageSection(role, "drivers");
}

/** Sell or transfer the ownership of a vehicle: admin only. */
export function canTransferVehicles(role: Role): boolean {
  return canManageSection(role, "fleet");
}

/** Change which driver a vehicle has: open to anyone who sees the fleet and either manages drivers or edits vehicles. */
export function canAssignDrivers(role: Role): boolean {
  return canViewSection(role, "fleet") && (canManageDrivers(role) || canEditVehicles(role));
}

/** Edit only a vehicle's capacity (tons): staff, which otherwise only reads the fleet, and whoever edits vehicles. */
export function canEditVehicleCapacity(role: Role): boolean {
  return role === "staff" || canEditVehicles(role);
}

/** Change the status (active, idle, workshop) of one or several vehicles: staff, which otherwise only reads the fleet, and whoever edits vehicles. */
export function canChangeVehicleStatus(role: Role): boolean {
  return role === "staff" || canEditVehicles(role);
}

/** Register a vehicle's documents (SOAT, tecno, policies) and its tax: staff, which otherwise only reads the fleet, and whoever edits vehicles. */
export function canRenewVehicleDocuments(role: Role): boolean {
  return role === "staff" || canEditVehicles(role);
}

/** Create vehicles and edit everything on a vehicle's file. The assistant does it with only read access to the fleet. */
export function canEditVehicles(role: Role): boolean {
  return canManageSection(role, "fleet") || role === "assistant";
}

/** Delete vehicles (one, several or all): only whoever fully manages the fleet. */
export function canDeleteVehicles(role: Role): boolean {
  return canManageSection(role, "fleet");
}

/** Upload, replace and delete a vehicle's files. */
export function canManageVehicleFiles(role: Role): boolean {
  return canEditVehicles(role);
}

/**
 * Petty cash (caja) is outside the role matrix: only users flagged with `hasPettyCash`
 * (a column on the user) see or use it, whatever their role. Closed for anything but `true`.
 */
export function canUsePettyCash(flag: unknown): boolean {
  return flag === true;
}

/**
 * Cotero payments (pagos a coteros) are outside the role matrix too: only users flagged with
 * `hasCoteroPayments` see or use them, whatever their role (an admin does not get it implicitly).
 * Closed for anything but `true`.
 */
export function canUseCoteroPayments(flag: unknown): boolean {
  return flag === true;
}

/**
 * The daily cash box (caja diaria) is outside the role matrix too: only users flagged with
 * `hasDailyCash` see or use it, whatever their role (an admin does not get it implicitly).
 * Closed for anything but `true`.
 */
export function canUseDailyCash(flag: unknown): boolean {
  return flag === true;
}

/**
 * Human resources (recursos humanos) is outside the role matrix too: only users flagged with
 * `hasHumanResources` see or use it, whatever their role (an admin does not get it implicitly).
 * Closed for anything but `true`.
 */
export function canUseHumanResources(flag: unknown): boolean {
  return flag === true;
}

/** A user's place in the one shared daily-cash chain: whose chain it is and whether she is its owner. */
export interface DailyCashAccess {
  ownerId: string;
  isOwner: boolean;
}

/**
 * Resolves a user's access to the daily cash. The flagged owner owns her chain; a user with
 * `dailyCashMemberOf` (and no flag) is a member of that owner's chain: she sees every box, creates
 * boxes and edits the ones she created. `null` = closed.
 */
export function dailyCashAccess(user: { id: string; hasDailyCash: unknown; dailyCashMemberOf: unknown }): DailyCashAccess | null {
  if (canUseDailyCash(user.hasDailyCash)) return { ownerId: user.id, isOwner: true };
  if (typeof user.dailyCashMemberOf === "string" && user.dailyCashMemberOf !== "") return { ownerId: user.dailyCashMemberOf, isOwner: false };
  return null;
}

/** The owner edits every box of her chain; a member only the boxes she created (`createdBy` null = the owner's). */
export function canEditBox(access: DailyCashAccess, userId: string, createdBy: string | null): boolean {
  return access.isOwner || (createdBy !== null && createdBy === userId);
}

/** Opening a closed box again is the owner's alone. */
export function canReopenBox(access: DailyCashAccess): boolean {
  return access.isOwner;
}

/**
 * The enturnamientos (vehicle turn queue) are outside the role matrix too: two flags on the user
 * decide. `canAdminTurns` administers (jornadas, window, order, any turn) and implies everything an
 * enturnadora does; `canEnturn` enturns and cancels her own turns while the window is open. Each is
 * closed for anything but `true`.
 */
export function canAdminTurns(flag: unknown): boolean {
  return flag === true;
}

export function canEnturn(flag: unknown): boolean {
  return flag === true;
}

/**
 * A user whose turn requests must name, for every stop, a client and finca of the clients catalog
 * (instead of a typed address). Closed for anything but `true`.
 */
export function requiresClientLocation(flag: unknown): boolean {
  return flag === true;
}

/**
 * A user whose turn requests must name, for every stop, a company point (punto de la empresa) instead of
 * an address or a finca. Closed for anything but `true`.
 */
export function requiresCompanyPoint(flag: unknown): boolean {
  return flag === true;
}

/** Sees and edits the company points page: administers the turns or has to pick a point on every stop. */
export function canManageCompanyPoints(adminFlag: unknown, requiresPointFlag: unknown): boolean {
  return canAdminTurns(adminFlag) || requiresCompanyPoint(requiresPointFlag);
}

/** Sees the enturnamientos page: administers them or enturns. */
export function canUseTurns(adminFlag: unknown, enturnFlag: unknown): boolean {
  return canAdminTurns(adminFlag) || canEnturn(enturnFlag);
}

/**
 * The "Alertas" view of the enturnamientos (clients without a recent arrival) belongs to the dispatcher,
 * whatever her turn flags: the role decides, never a flag.
 */
export function canSeeClientAlerts(role: Role): boolean {
  return role === "dispatcher";
}

/** What a user may do with the loading schedule ("Programación"): the admin confirms, the proposer proposes. */
export type LoadScheduleAccess = "admin" | "proposer";

/**
 * The loading schedule of the enturnamientos: whoever administers the turns, or the loader who may enturn
 * (role and flag both). Anyone else has no access (`null`).
 */
export function loadScheduleAccess(role: Role, adminFlag: unknown, enturnFlag: unknown): LoadScheduleAccess | null {
  if (canAdminTurns(adminFlag)) return "admin";
  return role === "loader" && canEnturn(enturnFlag) ? "proposer" : null;
}

/** Where the dispatcher and the enturner land when they may use the enturnamientos. */
export const TURNS_HOME = "/enturnamientos";

/** Where a user flagged for human resources lands when no transport section is open to the role. */
export const HUMAN_RESOURCES_HOME = "/recursos-humanos";

/**
 * The first section the user can see: where a redirect from a forbidden page lands. `hasHumanResources`
 * is the raw flag of the session user; it only matters for a role with no transport section (hr).
 * `hasTurns` says the user may open the enturnamientos (see `canUseTurns`); it only moves the
 * dispatcher and the enturner, whose home they are.
 */
export function homePath(role: Role, hasHumanResources?: unknown, hasTurns?: boolean): string {
  if (canViewSection(role, "today")) return "/";
  if (canViewSection(role, "fleet")) return "/flota";
  if ((role === "dispatcher" || role === "enturner") && hasTurns === true) return TURNS_HOME;
  // A commercial role lands on the section it works in, even when it can also read the other one.
  if (canManageSection(role, "loads")) return "/cargues";
  if (canViewSection(role, "loads")) return "/cargues";
  if (canUseHumanResources(hasHumanResources)) return HUMAN_RESOURCES_HOME;
  // A section page would redirect such a user back here and loop, so they get a page outside the guards.
  return NO_ACCESS_PATH;
}

/** Where a signed-in user with no section and no flag lands: it sits outside the guarded (app) layout. */
export const NO_ACCESS_PATH = "/sin-acceso";

/** The roles of the commercial area (the dispatcher and the loader): they work under the logistics brand. */
export function isCommercialRole(role: Role): boolean {
  return role === "dispatcher" || role === "loader";
}

export function sectionOfPath(pathname: string): Section | null {
  if (pathname === "/") return "today";
  const match = SECTION_PATHS.find(([, base]) => pathname === base || pathname.startsWith(`${base}/`));
  return match ? match[0] : null;
}

/** Thrown by the server guards when the signed-in user's role does not allow the operation. */
export class ForbiddenError extends Error {
  constructor(message = "No tienes permiso para realizar esta acción.") {
    super(message);
    this.name = "ForbiddenError";
  }
}
