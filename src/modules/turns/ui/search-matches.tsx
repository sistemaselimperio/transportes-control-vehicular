import { cn } from "@/lib/utils";
import type { TurnView } from "../domain/turn-board";
import { matchTurnSearch, searchMatchText } from "../domain/turn-search";

/** Which stops of a result matched the search (the row only shows the first one and "+2 paradas"). */
export function SearchMatches({ turn, term }: { turn: TurnView; term: string }) {
  return matchTurnSearch(turn, term).map((match) => (
    <span key={match.number ?? 0} className={cn("mt-0.5 block text-xs font-medium break-words", match.cancelled ? "text-destructive" : "text-brand")}>
      {searchMatchText(match)}
    </span>
  ));
}
