/**
 * The writes behind the MCP tools. Each one checks the token scope and the user's permission, runs the
 * same command the web uses (which checks the rules again against the stored data), invalidates and
 * answers the request as it is now. Creating, deleting and uploading files are left to the web.
 */
import { todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { createTurnCommands, type TurnPorts } from "@/modules/turns/application/turn-commands";
import { assignSchema, notFulfilledSchema, receptionSchema } from "@/modules/turns/application/turn-schemas";
import { nextWorkingDay } from "@/modules/turns/domain/turn-calendar";
import { TurnError } from "@/modules/turns/domain/turn-rules";
import { formatBogotaTime } from "@/modules/turns/domain/turn-window";
import { assertAllowed, assertDate, McpQueryError, type McpUser, type ToolName } from "./mcp-access";
import { describeTurn, type McpRepository } from "./turn-mcp-queries";

interface Dependencies {
  ports: TurnPorts;
  repository: McpRepository;
  /** Called once after each successful write. */
  invalidate: () => void;
  clock: () => Date;
}

interface Hours {
  desde: string;
  hasta: string;
}

const plateKey = (plate: string) => plate.replace(/[^a-z0-9]/gi, "").toUpperCase();

export function createTurnMcpWrites({ ports, repository, invalidate, clock }: Dependencies) {
  const commands = createTurnCommands(ports, clock);

  /** The answer of a saved change. A failed read must not look like a failed write. */
  async function saved<T>(read: () => Promise<T>) {
    invalidate();
    try {
      return await read();
    } catch (e) {
      console.error("MCP write summary failed", e);
      return { guardado: true, aviso: "El cambio se guardó, pero no se pudo leer el resultado." };
    }
  }

  async function summaryOf(turnId: number) {
    const turn = await ports.findTurn(turnId);
    // A cancelled request is not read any more.
    if (!turn) return { solicitud_id: turnId, estado: "cancelado" };
    const [day, rowsByDay] = await Promise.all([ports.findDay(turn.turnDayId), repository.loadTurnRowsByDay([turn.turnDayId])]);
    const row = rowsByDay.get(turn.turnDayId)?.find((t) => t.id === turnId);
    if (!row) return { solicitud_id: turnId, estado: turn.status };
    return { fecha: day?.date, ...describeTurn(row) };
  }

  async function onRequest(user: McpUser, tool: ToolName, turnId: number, write: () => Promise<void>) {
    assertAllowed(user, tool);
    await write();
    return saved(() => summaryOf(turnId));
  }

  async function vehicleIdOf(plate: string): Promise<number> {
    const vehicle = (await repository.loadAssignableVehicles()).find((v) => plateKey(v.plate) === plateKey(plate));
    if (!vehicle) throw new McpQueryError(`No hay un vehículo activo con la placa ${plate}.`);
    return vehicle.id;
  }

  async function windows() {
    const today = todayInBogota(clock());
    const nextDate: IsoDate = nextWorkingDay(today);
    const [day, next] = await Promise.all([repository.loadDayByDate(today), repository.loadDayByDate(nextDate)]);
    return {
      hoy: day && { fecha: today, activa: day.dayWindowEnabled, desde: formatBogotaTime(day.opensAt), hasta: formatBogotaTime(day.closesAt) },
      dia_siguiente: next && { fecha: nextDate, desde: formatBogotaTime(next.earlyOpensAt), hasta: formatBogotaTime(next.earlyClosesAt) },
    };
  }

  return {
    async assignVehicle(user: McpUser, input: { solicitud_id: number; placa: string | null; duracion_minutos?: number }) {
      return onRequest(user, "asignar_vehiculo", input.solicitud_id, async () => {
        const vehicleId = input.placa === null ? null : await vehicleIdOf(input.placa);
        await commands.assign(user.actor, input.solicitud_id, assignSchema.parse({ vehicleId, durationMinutes: input.duracion_minutos }));
      });
    },

    depart: (user: McpUser, input: { solicitud_id: number }) =>
      onRequest(user, "marcar_salida", input.solicitud_id, () => commands.depart(user.actor, input.solicitud_id)),

    arrive: (user: McpUser, input: { solicitud_id: number }) =>
      onRequest(user, "marcar_llegada", input.solicitud_id, () => commands.arrive(user.actor, input.solicitud_id)),

    undoDepart: (user: McpUser, input: { solicitud_id: number }) =>
      onRequest(user, "deshacer_salida", input.solicitud_id, () => commands.undoDepart(user.actor, input.solicitud_id)),

    undoArrive: (user: McpUser, input: { solicitud_id: number }) =>
      onRequest(user, "deshacer_llegada", input.solicitud_id, () => commands.undoArrive(user.actor, input.solicitud_id)),

    async notFulfilled(user: McpUser, input: { solicitud_id: number; motivo: string }) {
      return onRequest(user, "marcar_no_cumplido", input.solicitud_id, () =>
        commands.markNotFulfilled(user.actor, input.solicitud_id, notFulfilledSchema.parse(input.motivo)),
      );
    },

    cancel: (user: McpUser, input: { solicitud_id: number }) =>
      onRequest(user, "cancelar_solicitud", input.solicitud_id, () => commands.cancel(user.actor, input.solicitud_id)),

    cancelStop: (user: McpUser, input: { solicitud_id: number; parada_id: number }) =>
      onRequest(user, "cancelar_parada", input.solicitud_id, () => commands.cancelStop(user.actor, input.solicitud_id, input.parada_id)),

    /** An edit of the request that only moves it: everything else is sent back as it is stored. */
    async changeDate(user: McpUser, input: { solicitud_id: number; fecha: string }) {
      assertAllowed(user, "cambiar_fecha");
      const date = assertDate(input.fecha);
      const turn = await ports.findTurn(input.solicitud_id);
      if (!turn) throw new TurnError("La solicitud ya no existe. Recarga la página.");
      if ((await ports.findDay(turn.turnDayId))?.date === date) return summaryOf(turn.id);
      const active = turn.stops.filter((s) => s.status === "activa").sort((a, b) => a.position - b.position);
      // An edit without active stops cancels the request: old requests without stops cannot be moved here.
      if (active.length === 0) throw new TurnError("Esta solicitud no tiene paradas: cambia su fecha desde la aplicación.");
      await commands.updateTurn(user.actor, turn.id, {
        date,
        neededTime: turn.neededAt ? formatBogotaTime(turn.neededAt) : null,
        notes: turn.notes,
        // Without `filePath` each stop keeps its file; the cancelled ones stay as they are.
        stops: active.map((s) => ({
          id: s.id,
          remissionNumber: s.remissionNumber,
          destination: s.destination,
          mapsUrl: s.mapsUrl,
          weightKg: Math.round((s.weightTons ?? 0) * 1_000_000) / 1000,
          clientLocationId: s.clientLocationId,
          companyPointId: s.companyPointId,
        })),
      });
      return saved(() => summaryOf(turn.id));
    },

    async reception(user: McpUser, input: { accion: "abrir" | "cerrar"; hoy?: Hours & { activa?: boolean }; dia_siguiente?: Hours }) {
      assertAllowed(user, "ventana_recepcion");
      if (input.accion === "cerrar") {
        await commands.closeReceptionNow(user.actor);
      } else {
        // The same shape and messages as the reception form of the web.
        const form = receptionSchema.parse({
          opensTime: input.hoy?.desde,
          closesTime: input.hoy?.hasta,
          dayWindowEnabled: input.hoy && String(input.hoy.activa ?? true),
          earlyOpensTime: input.dia_siguiente?.desde,
          earlyClosesTime: input.dia_siguiente?.hasta,
        });
        await commands.saveReception(user.actor, form);
      }
      return saved(windows);
    },
  };
}

export type TurnMcpWrites = ReturnType<typeof createTurnMcpWrites>;
