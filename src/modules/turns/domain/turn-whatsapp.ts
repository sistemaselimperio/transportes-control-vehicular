/**
 * The WhatsApp message the admin sends about an assigned request: day, plate, total weight, every active
 * stop in order (remission, client · finca or point, address, weight, Maps link), the whole route and the
 * note. It opens wa.me with the text only, so the sender picks the contact or group. Pure.
 */
import { formatDisplayDate, type IsoDate } from "@/modules/shared/domain/dates";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { routeUrl, stopMapsUrl } from "./stop-routes";
import { activeStops, stopPlaceText, stopTitle, type StopRow } from "./turn-stops";

export interface WhatsAppTurn {
  date: IsoDate;
  plate: string | null;
  weightTons: number | null;
  notes: string | null;
  stops: readonly StopRow[];
}

const oneLine = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(", ");

function stopBlock(stop: StopRow, index: number): string {
  const title = oneLine(stopTitle(stop));
  const place = oneLine(stopPlaceText(stop));
  const head = [stop.remissionNumber, title].filter(Boolean).join(" · ");
  const lines = [`*${index + 1}.* ${head}`];
  if (place !== "" && place !== title && !title.endsWith(place)) lines.push(place);
  if (stop.weightTons !== null) lines.push(formatCapacityTons(stop.weightTons));
  const maps = stopMapsUrl(stop);
  if (maps) lines.push(maps);
  return lines.join("\n");
}

/** The message text, in WhatsApp's light markup (*bold*). */
export function turnWhatsAppText(turn: WhatsAppTurn): string {
  const stops = activeStops(turn.stops);
  const header = [`*Enturnamiento ${formatDisplayDate(turn.date)}*`];
  if (turn.plate) header.push(`Carro: ${turn.plate}`);
  if (turn.weightTons !== null) header.push(`Peso total: ${formatCapacityTons(turn.weightTons)}`);
  const parts = [header.join("\n"), ...stops.map(stopBlock)];
  const route = stops.length > 1 ? routeUrl(turn.stops) : null;
  if (route) parts.push(`Ruta: ${route}`);
  if (turn.notes?.trim()) parts.push(`Observación: ${turn.notes.trim()}`);
  return parts.join("\n\n");
}

/** wa.me with the message and no number: WhatsApp asks whom to send it to. */
export function turnWhatsAppUrl(turn: WhatsAppTurn): string {
  return `https://wa.me/?text=${encodeURIComponent(turnWhatsAppText(turn))}`;
}
