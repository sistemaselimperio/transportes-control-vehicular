/** Google Maps links of the stops of a request: one per stop and the whole route. Pure. */
import { activeStops, MAX_STOPS, stopPlaceText, type StopRow } from "./turn-stops";

/** Where every route starts and ends: the yard the vehicles leave from, in Chiquinquirá (lat,lng). */
const BASE = "5.6066769,-73.837669";

const search = (query: string) => `https://www.google.com/maps/search/?api=1&query=${query}`;

/** Several printed lines become one line. */
const oneLine = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(", ");

/**
 * The link that opens one stop in Maps: the pasted link of its company point or finca, the link pasted on
 * the stop, the coordinates of the point or finca, then a search by its address. Null when there is nothing
 * to look for.
 */
export function stopMapsUrl(stop: Pick<StopRow, "destination" | "mapsUrl" | "location" | "point">): string | null {
  const { location, point } = stop;
  if (point?.mapsUrl) return point.mapsUrl;
  if (location?.mapsUrl) return location.mapsUrl;
  if (stop.mapsUrl) return stop.mapsUrl;
  const found = point ?? location;
  if (found && found.latitude !== null && found.longitude !== null) return search(`${found.latitude},${found.longitude}`);
  const place = oneLine(stopPlaceText(stop));
  return place === "" ? null : search(encodeURIComponent(place));
}

/** One waypoint: lat,lng when the point or finca has coordinates, else its address. Blank when the stop has neither. */
function waypoint(stop: Pick<StopRow, "destination" | "location" | "point">): string {
  const found = stop.point ?? stop.location;
  if (found && found.latitude !== null && found.longitude !== null) return `${found.latitude},${found.longitude}`;
  return oneLine(stopPlaceText(stop));
}

/**
 * The route through the active stops in order, from and back to the yard in Chiquinquirá. Null when no stop has a place.
 * Maps accepts at most 9 waypoints, so the first 9 are used.
 */
export function routeUrl(stops: readonly StopRow[]): string | null {
  const waypoints = activeStops(stops)
    .map(waypoint)
    .filter((w) => w !== "")
    .slice(0, MAX_STOPS);
  if (waypoints.length === 0) return null;
  const base = encodeURIComponent(BASE);
  return `https://www.google.com/maps/dir/?api=1&origin=${base}&destination=${base}&waypoints=${waypoints.map(encodeURIComponent).join("%7C")}&travelmode=driving`;
}
