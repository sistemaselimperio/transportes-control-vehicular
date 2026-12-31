/** The user-facing message of a turn command that threw: shared by the web actions and the MCP tools. */
import { actionFailure } from "@/modules/shared/application/action-failure";
import { TurnError } from "../domain/turn-rules";

/** The message of each constraint a race can hit after the command's own check passed. */
const UNIQUE = {
  turn_days_date_uq: "Ya hay un horario de pedidos para esa fecha.",
  turns_remission_active_uq: "Esa remisión ya tiene una solicitud activa.",
  turn_stops_remission_active_uq: "Esa remisión ya tiene una solicitud activa.",
  mule_allotments_date_vehicle_uq: "La asignación cambió mientras la revisabas. Recarga la página.",
  turn_stops_turn_position_uq: "La solicitud cambió mientras la editabas. Recarga la página.",
};

export function turnFailure(error: unknown, label: string, alsoExpected: ReadonlyArray<abstract new (...args: never[]) => Error> = []) {
  return actionFailure(error, { label, expected: [TurnError, ...alsoExpected], unique: UNIQUE });
}
