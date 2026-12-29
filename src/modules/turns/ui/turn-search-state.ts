/** Pure state of the search box and the plate filter. No React here. */

export interface SearchDraft {
  /** What the box shows. */
  draft: string;
  /** The term the server last answered with; empty when not searching. */
  seen: string;
  /** Terms asked for and not answered yet, oldest first. */
  sent: readonly string[];
}

/** Records that a term was asked for. */
export function sentTerm(state: SearchDraft, term: string): SearchDraft {
  return term === (state.sent.at(-1) ?? state.seen) ? state : { ...state, sent: [...state.sent, term] };
}

/**
 * Follows the term the server answered with. The answer to something typed never rewrites the box (the user may
 * be further ahead); any other change (another range, a link) replaces its text.
 */
export function syncSearchDraft(state: SearchDraft, applied: string): SearchDraft {
  if (applied === state.seen) return state;
  const echo = state.sent.indexOf(applied);
  return echo === -1 ? { draft: applied, seen: applied, sent: [] } : { draft: state.draft, seen: applied, sent: state.sent.slice(echo + 1) };
}

/** Each assigned plate once, sorted. */
export function plateOptions(plates: ReadonlyArray<string | null>): string[] {
  return [...new Set(plates.flatMap((p) => p ?? []))].sort((a, b) => a.localeCompare(b));
}

export function filterByPlate<T extends { plate: string | null }>(turns: readonly T[], plate: string): T[] {
  return plate === "" ? [...turns] : turns.filter((t) => t.plate === plate);
}

/** The open request and every request of its jornada (the assignment weighs those only). */
export function panelTurns<T extends { id: number; date: string }>(id: number | null, turns: readonly T[]): { current: T | undefined; sameDay: T[] } {
  const current = id === null ? undefined : turns.find((t) => t.id === id);
  return { current, sameDay: current ? turns.filter((t) => t.date === current.date) : [] };
}
