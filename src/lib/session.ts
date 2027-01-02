import { headers } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { canAssignDrivers, canChangeVehicleStatus, canDeleteVehicles, canDeliverOrders, canEditVehicleCapacity, canEditVehicles, canRenewVehicleDocuments, canManageSection, canManageVehicleFiles, canTransferVehicles, canUseCoteroPayments, canUseHumanResources, dailyCashAccess, canManageCompanyPoints, canUseTurns, canUsePettyCash, canViewSection, ForbiddenError, homePath, parseRole, type Section } from "@/lib/permissions";

/** The session of this request, read once however many components ask. Reads headers: request time only. */
export const getRequestSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** Where a redirect from a page the session user cannot open lands: the role's home, or the flagged areas they use. */
function homeOf(user: { role?: unknown; hasHumanResources?: unknown; canAdminTurns?: unknown; canEnturn?: unknown }): string {
  return homePath(parseRole(user.role), user.hasHumanResources, canUseTurns(user.canAdminTurns, user.canEnturn));
}

/** Server actions and route handlers are callable directly: always re-check the session. */
export async function requireSession() {
  const session = await getRequestSession();
  if (!session) throw new Error("No autorizado");
  return session;
}

/**
 * Every write goes through a guard like this one: the role must manage the section it writes to
 * (see `ACCESS` in permissions). Throws `ForbiddenError` otherwise.
 */
export async function requireSectionManager(section: Section) {
  const session = await requireSession();
  if (!canManageSection(parseRole(session.user.role), section)) throw new ForbiddenError();
  return session;
}

/** Delivering orders (and undoing it): whoever manages the orders or the loads. Throws `ForbiddenError` otherwise. */
export async function requireOrderDeliverer() {
  const session = await requireSession();
  if (!canDeliverOrders(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Driver writes. */
export const requireDriverManager = () => requireSectionManager("drivers");

/** Vehicle create and edit (and everything else on a vehicle's file except deleting it). */
export async function requireVehicleEditor() {
  const session = await requireSession();
  if (!canEditVehicles(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Deleting vehicles, one or all. */
export async function requireVehicleDeleter() {
  const session = await requireSession();
  if (!canDeleteVehicles(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Uploading, replacing and deleting a vehicle's files. */
export async function requireVehicleFileManager() {
  const session = await requireSession();
  if (!canManageVehicleFiles(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Selling or transferring a vehicle. */
export async function requireVehicleTransferer() {
  const session = await requireSession();
  if (!canTransferVehicles(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Changing a vehicle's driver: open to anyone who sees the fleet and manages drivers or edits vehicles. Throws `ForbiddenError` otherwise. */
export async function requireDriverAssigner() {
  const session = await requireSession();
  if (!canAssignDrivers(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Changing only a vehicle's capacity: staff and whoever edits vehicles. Throws `ForbiddenError` otherwise. */
export async function requireCapacityEditor() {
  const session = await requireSession();
  if (!canEditVehicleCapacity(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Changing the status of one or several vehicles: staff and whoever edits vehicles. Throws `ForbiddenError` otherwise. */
export async function requireStatusChanger() {
  const session = await requireSession();
  if (!canChangeVehicleStatus(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** Registering a vehicle's documents and tax: staff and whoever edits vehicles. Throws `ForbiddenError` otherwise. */
export async function requireDocumentRenewer() {
  const session = await requireSession();
  if (!canRenewVehicleDocuments(parseRole(session.user.role))) throw new ForbiddenError();
  return session;
}

/** The role of this request's user, `null` without a session. */
export async function getRequestRole() {
  const session = await getRequestSession();
  return session ? parseRole(session.user.role) : null;
}

/** For pages: sends a signed-out user to the login and a role that cannot see the section to its home. */
export async function requireSectionAccess(section: Section) {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  const role = parseRole(session.user.role);
  if (!canViewSection(role, section)) redirect(homeOf(session.user));
  return role;
}

/**
 * Petty-cash reads and writes: only users flagged with `hasPettyCash` (not a role). The flag is read
 * from the stored session user on every call, so it cannot be skipped by calling an action directly.
 * Throws `ForbiddenError` otherwise.
 */
export async function requirePettyCash() {
  const session = await requireSession();
  if (!canUsePettyCash(session.user.hasPettyCash)) throw new ForbiddenError();
  return session;
}

/** For petty-cash pages: sends a signed-out user to the login and anyone without the flag to its home. */
export async function requirePettyCashAccess() {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  if (!canUsePettyCash(session.user.hasPettyCash)) redirect(homeOf(session.user));
  return session;
}

/**
 * Cotero-payment reads and writes: only users flagged with `hasCoteroPayments` (not a role, and not
 * implied by admin). The flag is read from the stored session user on every call, so it cannot be
 * skipped by calling an action directly. Throws `ForbiddenError` otherwise.
 */
export async function requireCoteroPayments() {
  const session = await requireSession();
  if (!canUseCoteroPayments(session.user.hasCoteroPayments)) throw new ForbiddenError();
  return session;
}

/** For cotero-payment pages: sends a signed-out user to the login and anyone without the flag to its home. */
export async function requireCoteroPaymentsAccess() {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  if (!canUseCoteroPayments(session.user.hasCoteroPayments)) redirect(homeOf(session.user));
  return session;
}

/**
 * Human-resources reads and writes: only users flagged with `hasHumanResources` (not a role, and not
 * implied by admin). The flag is read from the stored session user on every call, so it cannot be
 * skipped by calling an action directly. Throws `ForbiddenError` otherwise.
 */
export async function requireHumanResources() {
  const session = await requireSession();
  if (!canUseHumanResources(session.user.hasHumanResources)) throw new ForbiddenError();
  return session;
}

/** For human-resources pages: sends a signed-out user to the login and anyone without the flag to its home. */
export async function requireHumanResourcesAccess() {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  if (!canUseHumanResources(session.user.hasHumanResources)) redirect(homeOf(session.user));
  return session;
}

/**
 * Daily-cash reads and writes: the owner (flag `hasDailyCash`) and the members of her chain
 * (`dailyCashMemberOf`). Returns the session and the resolved access; what each may edit is the
 * commands' job (`canEditBox`). Read from the stored session user on every call, so it cannot be
 * skipped by calling an action directly. Throws `ForbiddenError` for anyone else.
 */
export async function requireDailyCash() {
  const session = await requireSession();
  const access = dailyCashAccess({ id: session.user.id, hasDailyCash: session.user.hasDailyCash, dailyCashMemberOf: session.user.dailyCashMemberOf });
  if (!access) throw new ForbiddenError();
  return { session, access };
}

/** For the daily-cash pages: sends a signed-out user to the login and anyone outside the chain to its home. Returns the access and the user id. */
export async function requireDailyCashAccess() {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  const access = dailyCashAccess({ id: session.user.id, hasDailyCash: session.user.hasDailyCash, dailyCashMemberOf: session.user.dailyCashMemberOf });
  if (!access) redirect(homeOf(session.user));
  return { ...access, userId: session.user.id };
}

/**
 * Enturnamientos reads and writes: only users flagged with `canAdminTurns` or `canEnturn` (not a role).
 * The flags are read from the stored session user on every call, so they cannot be skipped by calling an
 * action directly. What each flag may do (window, ownership) is the domain rules' job. Throws
 * `ForbiddenError` otherwise.
 */
export async function requireTurns() {
  const session = await requireSession();
  if (!canUseTurns(session.user.canAdminTurns, session.user.canEnturn)) throw new ForbiddenError();
  return session;
}

/** For the enturnamientos page: sends a signed-out user to the login and anyone without a flag to its home. */
export async function requireTurnsAccess() {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  if (!canUseTurns(session.user.canAdminTurns, session.user.canEnturn)) redirect(homeOf(session.user));
  return session;
}

/**
 * Company-point reads and writes (the "Puntos" page of the enturnamientos): users who administer the turns or
 * must pick a point on every stop. The flags are read from the stored session user on every call. Throws
 * `ForbiddenError` otherwise.
 */
export async function requireCompanyPoints() {
  const session = await requireSession();
  if (!canManageCompanyPoints(session.user.canAdminTurns, session.user.requiresCompanyPoint)) throw new ForbiddenError();
  return session;
}

/** For the company points page: sends a signed-out user to the login and anyone without access to its home. */
export async function requireCompanyPointsAccess() {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  if (!canManageCompanyPoints(session.user.canAdminTurns, session.user.requiresCompanyPoint)) redirect(homeOf(session.user));
  return session;
}
