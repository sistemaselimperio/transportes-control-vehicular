/**
 * The remission search of the enturnamientos (turns admin only): what is typed, how it is compared and which
 * stop of a request matched. The repository compares in SQL with the same tables exported here, so the rows
 * it finds and the match shown on each one always agree. Pure.
 */
import { collapseWhitespace } from "@/modules/shared/domain/search-key";
import { stopTitle, type StopRow } from "./turn-stops";

export const TURN_SEARCH_PARAM = "buscar";
export const TURN_PLATE_PARAM = "placa";
export const TURN_SEARCH_MIN = 2;
export const TURN_SEARCH_MAX = 100;
/** The requests a search shows; one more is read to know whether there are others. */
export const TURN_SEARCH_LIMIT = 50;

const ACCENTED = "ÁÀÂÄÃÅáàâäãåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÑñÇç";
const PLAIN = "AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCc";
/** Combining grave, acute, circumflex, tilde, diaeresis and cedilla: accents stored decomposed. */
const COMBINING = "\u0300\u0301\u0302\u0303\u0308\u0327";

/** The `from` and `to` of SQL `translate()`: characters of `from` without a counterpart in `to` are removed. */
export const FOLD_FROM = `${ACCENTED}\u00a0${COMBINING}`;
export const FOLD_TO = `${PLAIN} `;

/** What is ignored when comparing remission numbers: spaces, hyphens and dashes (same pattern in SQL). */
export const REMISSION_SEPARATORS = "[\\s\u2010-\u2015\u2212-]+";

const FOLD_MAP = new Map(Array.from(FOLD_FROM, (char, i) => [char, FOLD_TO.charAt(i)]));

/** Lower case, without accents, one space between words. */
export function foldSearchText(text: string): string {
  return Array.from(text, (char) => FOLD_MAP.get(char) ?? char)
    .join("")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function compactNumber(folded: string): string {
  return folded.replace(new RegExp(REMISSION_SEPARATORS, "g"), "");
}

const first = (value: unknown): string => {
  const single: unknown = Array.isArray(value) ? value[0] : value;
  return typeof single === "string" ? single : "";
};

/** The search term of a text: trimmed, single-spaced and capped; empty while it is too short to search. */
export function parseTurnSearch(value: unknown): string {
  const term = collapseWhitespace(first(value)).slice(0, TURN_SEARCH_MAX).trim();
  return foldSearchText(term).trim().length < TURN_SEARCH_MIN ? "" : term;
}

/** The parts a term is compared by: as text, and as a remission number (null when only punctuation is left). */
function searchParts(term: string): { text: string; number: string | null } {
  const text = foldSearchText(term).trim();
  const number = compactNumber(text);
  return { text, number: /[a-z0-9]/.test(number) ? number : null };
}

const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

/** The `LIKE` patterns of a term, with the wildcards typed by the user escaped. */
export function searchPatterns(term: string): { text: string; number: string | null } {
  const { text, number } = searchParts(term);
  return { text: likePattern(text), number: number === null ? null : likePattern(number) };
}

/** A stop of a request (or the request itself when it has none) that the term was found in. */
export interface SearchMatch {
  /** The stop's number as the detail panel lists it; null on a request without stops. */
  number: number | null;
  remissionNumber: string | null;
  place: string;
  cancelled: boolean;
}

export interface SearchableTurn {
  remissionNumber: string | null;
  destination: string;
  stops: readonly StopRow[];
}

/** Which stops matched, cancelled ones included. A request without stops is compared by its legacy fields. */
export function matchTurnSearch(turn: SearchableTurn, term: string): SearchMatch[] {
  const { text, number } = searchParts(term);
  if (text === "") return [];
  const inText = (value: string | null | undefined) => value != null && foldSearchText(value).includes(text);
  const inNumber = (value: string | null) => inText(value) || (number !== null && value !== null && compactNumber(foldSearchText(value)).includes(number));

  if (turn.stops.length === 0) {
    if (!inNumber(turn.remissionNumber) && !inText(turn.destination)) return [];
    return [{ number: null, remissionNumber: turn.remissionNumber, place: turn.destination, cancelled: false }];
  }
  return [...turn.stops]
    .sort((a, b) => a.position - b.position)
    .flatMap((stop, index): SearchMatch[] => {
      const found =
        inNumber(stop.remissionNumber) ||
        [stop.destination, stop.location?.clientName, stop.location?.locationName, stop.point?.label].some(inText);
      return found ? [{ number: index + 1, remissionNumber: stop.remissionNumber, place: stopTitle(stop), cancelled: stop.status === "cancelada" }] : [];
    });
}

/** "Parada 2 (cancelada): CEM-320 · Agro · Finca La Y". */
export function searchMatchText({ number, remissionNumber, place, cancelled }: SearchMatch): string {
  const stop = number === null ? "" : `Parada ${number}${cancelled ? " (cancelada)" : ""}: `;
  const remission = remissionNumber ?? (number === null ? null : "Sin remisión");
  return stop + [remission, collapseWhitespace(place)].filter(Boolean).join(" · ");
}

export interface TurnSearch {
  term: string;
  /** Empty for every vehicle. */
  plate: string;
}

/** The search the URL asks for; null when there is none or the actor may not search (turns admins only). */
export function turnSearchRequest(actor: { canAdmin: boolean }, params: { buscar?: unknown; placa?: unknown }): TurnSearch | null {
  if (!actor.canAdmin) return null;
  const term = parseTurnSearch(params.buscar);
  return term === "" ? null : { term, plate: first(params.placa).trim() };
}

/** The query string (no leading `?`) of the page for a search, keeping any other param. */
export function turnSearchQuery(current: string, { term, plate }: TurnSearch): string {
  const params = new URLSearchParams(current);
  if (term) params.set(TURN_SEARCH_PARAM, term);
  else params.delete(TURN_SEARCH_PARAM);
  // Without a text the plate filters on the screen: it does not travel.
  if (term && plate) params.set(TURN_PLATE_PARAM, plate);
  else params.delete(TURN_PLATE_PARAM);
  return params.toString();
}
