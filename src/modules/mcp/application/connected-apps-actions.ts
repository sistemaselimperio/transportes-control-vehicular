"use server";

/**
 * Self-service actions over the apps connected to the signed-in account. The user id always comes from the
 * session; the only input is which of their own apps to disconnect.
 */
import { z } from "zod";
import { db } from "@/db";
import { requireSession } from "@/lib/session";
import { actionFailure } from "@/modules/shared/application/action-failure";
import { connectedClientsQuery, revocationDeletes } from "../infrastructure/oauth-revocation";

export interface ConnectedApp {
  clientId: string;
  name: string | null;
}

export type ConnectedAppsResult = { ok: true; apps: ConnectedApp[] } | { ok: false; error: string };

const clientIdSchema = z.string().min(1).optional();

export async function listConnectedAppsAction(): Promise<ConnectedAppsResult> {
  try {
    const session = await requireSession();
    return { ok: true, apps: await connectedClientsQuery(db, session.user.id) };
  } catch (e) {
    return actionFailure(e, { label: "connected apps", expected: [] });
  }
}

/** Disconnects one app, or all of them without `clientId`. Returns the apps still connected. */
export async function disconnectAppsAction(clientId?: unknown): Promise<ConnectedAppsResult> {
  try {
    const session = await requireSession();
    const target = clientIdSchema.parse(clientId);
    await db.transaction(async (tx) => {
      for (const query of revocationDeletes(tx, session.user.id, target)) await query;
    });
    return { ok: true, apps: await connectedClientsQuery(db, session.user.id) };
  } catch (e) {
    return actionFailure(e, { label: "connected apps", expected: [] });
  }
}
