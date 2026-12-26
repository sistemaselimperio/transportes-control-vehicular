/**
 * The day at a glance. It only composes the queries of each area, so each part follows that area's own
 * permission rule and data minimization; a part the user may not see is left out.
 */
import { todayInBogota } from "@/modules/shared/domain/dates";
import type { CashMcpQueries } from "./cash-mcp-queries";
import type { FleetMcpQueries } from "./fleet-mcp-queries";
import { allowedTools, assertAllowed, MAX_LIMIT, McpQueryError, type McpUser, type ToolName } from "./mcp-access";
import type { OrdersLoadsMcpQueries } from "./orders-loads-mcp-queries";
import type { TurnMcpQueries } from "./turn-mcp-queries";

export interface TodayMcpSources {
  turns: TurnMcpQueries;
  commercial: OrdersLoadsMcpQueries;
  fleet: FleetMcpQueries;
  cash: CashMcpQueries;
}

/** Fleet alerts listed; the whole list is `vencimientos_flota`. */
export const TOP_ALERTS = 5;

export function createTodayMcpQueries({ turns, commercial, fleet, cash }: TodayMcpSources, now: () => Date) {
  return {
    async summary(user: McpUser) {
      assertAllowed(user, "resumen_hoy");
      const today = todayInBogota(now());
      const allowed = new Set(allowedTools(user));
      const part = <T>(tool: ToolName, read: () => Promise<T>) => (allowed.has(tool) ? read() : Promise.resolve(undefined));

      const [turnos, cargues, pedidos_por_cargar, flota, caja_menor, caja_diaria] = await Promise.all([
        part("turnos_por_fecha", async () => {
          const { total, dias } = await turns.turnsByDate(user, { desde: today, limite: MAX_LIMIT });
          const byStatus: Record<string, number> = {};
          for (const turn of dias.flatMap((d) => d.solicitudes)) byStatus[turn.estado] = (byStatus[turn.estado] ?? 0) + 1;
          const pending = await turns.pendingRequests(user, { fecha: today, limite: 1 });
          return { total, por_estado: byStatus, solicitudes_pendientes: pending.total };
        }),
        part("cargues_por_fecha", async () => {
          const { totales } = await commercial.loadsByDate(user, { desde: today });
          return { cargues: totales.cargues, toneladas: totales.toneladas };
        }),
        part("pedidos_por_cargar", async () => ({ total: (await commercial.ordersToLoad(user, { limite: 1 })).total })),
        part("vencimientos_flota", async () => {
          const { total, alertas } = await fleet.expirations(user, {});
          const overdue = alertas.filter((a) => a.estado === "vencido").length;
          return { total_alertas: total, vencidas: overdue, por_vencer: total - overdue, principales: alertas.slice(0, TOP_ALERTS) };
        }),
        part("resumen_caja_menor", async () => {
          const summary = await cash.pettyCashSummary(user);
          return { saldo_actual: summary.saldo_actual, por_revisar: summary.total_por_revisar };
        }),
        part("caja_diaria", async () => {
          try {
            // With a date the answer is one box, never the list.
            const answer = await cash.dailyCash(user, { fecha: today, limite: 1 });
            if (!("caja" in answer) || !answer.caja) return { creada: false };
            const { caja } = answer;
            return { creada: true, estado: caja.estado, esperado: caja.esperado, contado: caja.contado, diferencia: caja.diferencia };
          } catch (e) {
            // The only refusal left for today's date is that there is no box yet.
            if (e instanceof McpQueryError) return { creada: false };
            throw e;
          }
        }),
      ]);

      // JSON drops the parts that are undefined, so the answer only carries what the user may see.
      return JSON.parse(JSON.stringify({ fecha: today, turnos, cargues, pedidos_por_cargar, flota, caja_menor, caja_diaria })) as {
        fecha: string;
        turnos?: typeof turnos;
        cargues?: typeof cargues;
        pedidos_por_cargar?: typeof pedidos_por_cargar;
        flota?: typeof flota;
        caja_menor?: typeof caja_menor;
        caja_diaria?: { creada: boolean };
      };
    },
  };
}

export type TodayMcpQueries = ReturnType<typeof createTodayMcpQueries>;
