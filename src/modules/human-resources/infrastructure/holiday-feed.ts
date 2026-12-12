/** The public Nager.Date service the holidays are loaded from. */
import { HumanResourcesError } from "../domain/employee";

export const HOLIDAY_FEED_URL = "https://date.nager.at/api/v3/publicholidays";
const TIMEOUT_MS = 8000;

type FetchLike = (url: string, init?: { signal?: AbortSignal; cache?: RequestCache }) => Promise<Response>;

/** Fetches the raw holiday list of a year; any failure becomes a message for the user. */
export function createHolidayFeed(fetchImpl: FetchLike = fetch) {
  return async function holidayFeed(year: number): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(`${HOLIDAY_FEED_URL}/${year}/CO`, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    } catch {
      throw new HumanResourcesError("No se pudo conectar con el servicio de festivos. Intenta de nuevo más tarde.");
    }
    if (!response.ok) throw new HumanResourcesError(`El servicio de festivos respondió ${response.status}.`);
    try {
      return await response.json();
    } catch {
      throw new HumanResourcesError("El servicio de festivos respondió algo inesperado.");
    }
  };
}

export const holidayFeed = createHolidayFeed();
