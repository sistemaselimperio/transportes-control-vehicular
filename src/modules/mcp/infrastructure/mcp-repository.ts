import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { parseRole } from "@/lib/permissions";
import { turnActorOf } from "@/modules/turns/application/turn-actor";
import { loadClientsLastArrival } from "@/modules/turns/infrastructure/client-arrival-repository";
import { loadAssignableVehicles, loadDayByDate, loadDaysBetween, loadTurnRowsByDay, turnRepository } from "@/modules/turns/infrastructure/turn-repository";
import type { McpRepository, McpUser } from "../application/turn-mcp-queries";

export const mcpRepository: McpRepository = {
  loadDayByDate,
  loadDaysBetween,
  loadTurnRowsByDay,
  async findTurnDayId(turnId) {
    return (await turnRepository.findTurn(turnId))?.turnDayId ?? null;
  },
  loadAssignableVehicles,
  loadClientsLastArrival,
};

/** The user a token belongs to, with today's role and flags: a token never carries permissions. */
export async function loadMcpUser(userId: string): Promise<McpUser | null> {
  const { user } = schema;
  const [row] = await db
    .select({
      id: user.id,
      role: user.role,
      canAdminTurns: user.canAdminTurns,
      canEnturn: user.canEnturn,
      requiresClientLocation: user.requiresClientLocation,
      requiresCompanyPoint: user.requiresCompanyPoint,
    })
    .from(user)
    .where(eq(user.id, userId));
  return row ? { actor: turnActorOf({ user: row }), role: parseRole(row.role) } : null;
}
