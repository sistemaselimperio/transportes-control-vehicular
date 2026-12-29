"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { parseTurnSearch, turnSearchQuery } from "../domain/turn-search";
import { sentTerm, syncSearchDraft, type SearchDraft } from "./turn-search-state";

/** Typing pauses this long before the search goes to the server. */
const SEARCH_DELAY_MS = 300;

/**
 * The search box and the plate filter, kept in the URL (`buscar`, `placa`) so a reload keeps them. Typing
 * navigates with `router.replace` after a short pause; the box keeps its own value meanwhile.
 */
export function useTurnSearch(applied: { query: string; plate: string } | null) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const appliedTerm = applied?.query ?? "";
  const [state, setState] = useState<SearchDraft>({ draft: appliedTerm, seen: appliedTerm, sent: [] });
  const synced = syncSearchDraft(state, appliedTerm);
  if (synced !== state) setState(synced);
  const [plate, setPlate] = useState(applied?.plate ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Until an answer arrives the URL is still the old one, so it cannot tell what was last asked for.
  const inFlight = useRef(false);
  useEffect(() => {
    if (!pending) inFlight.current = false;
  }, [pending]);

  const cancelTimer = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function navigate(term: string, nextPlate: string) {
    const { pathname, search, hash } = window.location;
    const query = turnSearchQuery(search, { term, plate: nextPlate });
    // With a request in flight the last one asked for must win, even when it matches the URL.
    if (!inFlight.current && query === new URLSearchParams(search).toString()) return;
    inFlight.current = true;
    setState((current) => sentTerm(current, term));
    startTransition(() => router.replace(`${pathname}${query ? `?${query}` : ""}${hash}`, { scroll: false }));
  }

  function type(value: string) {
    setState((current) => ({ ...current, draft: value }));
    cancelTimer();
    timer.current = setTimeout(() => navigate(parseTurnSearch(value), plate), SEARCH_DELAY_MS);
  }

  function clear() {
    setState((current) => ({ ...current, draft: "" }));
    cancelTimer();
    navigate("", plate);
  }

  function choosePlate(next: string) {
    setPlate(next);
    cancelTimer();
    navigate(parseTurnSearch(state.draft), next);
  }

  return { draft: state.draft, plate, pending, type, clear, choosePlate };
}
