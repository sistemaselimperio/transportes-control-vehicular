"use client";

import { ArrowUpRight, BookOpen, ClipboardCheck, Loader2, Search, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { TabBar } from "@/components/app/tab-bar";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { HISTORY_SEARCH_MAX, HISTORY_TABS, historyQuery, type HistoryTab } from "../domain/history-tab";
import { Section } from "./file-section";

const ICONS = { preoperacionales: ClipboardCheck, "parte-diario": Sun, bitacora: BookOpen } as const;
const TABS = HISTORY_TABS.map((t) => ({ ...t, icon: ICONS[t.key] }));

const PLACEHOLDERS: Record<HistoryTab, string> = {
  preoperacionales: "Buscar en preoperacionales…",
  "parte-diario": "Buscar en partes diarios…",
  bitacora: "Buscar en la bitácora…",
};

/** Typing pauses this long before the search goes to the server. */
const SEARCH_DELAY_MS = 300;

export interface HistoryLink {
  href: string;
  label: string;
}

/**
 * "Historial" of the vehicle file: Preoperacionales, Parte diario and Bitácora as read-only lists of the
 * latest records, with a text search above them. The tab lives in the `historial` search param and the
 * search in `buscar`, so a link opens on them. Each panel is rendered by the server and passed in; only
 * the active one is mounted, and only the open tab's data is filtered. Beside the tabs, a link opens the
 * active tab's full page on this vehicle (`null` hides it for that tab).
 *
 * Switching tabs rewrites the URL with `history.replaceState` (no server round trip, as in the fleet
 * tabs) unless a search is on: a search drops with the tab change, and the server re-renders so the
 * lists come unfiltered. Typing navigates with `router.replace` after a short pause; the input keeps
 * its own value meanwhile, so the server's answer never rewrites what is being typed.
 */
export function VehicleHistorySection({
  initialTab,
  initialSearch,
  panels,
  links,
}: {
  initialTab: HistoryTab;
  /** The text the server filtered the open tab by; empty for none. */
  initialSearch: string;
  panels: Record<HistoryTab, ReactNode>;
  links: Record<HistoryTab, HistoryLink | null>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<HistoryTab>(initialTab);
  const [search, setSearch] = useState(initialSearch);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const link = links[tab];

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  /** Asks the server for the lists of `nextTab` filtered by `term`. */
  function navigate(nextTab: HistoryTab, term: string) {
    const { pathname, search: current, hash } = window.location;
    startTransition(() => router.replace(`${pathname}?${historyQuery(current, { tab: nextTab, search: term })}${hash}`, { scroll: false }));
  }

  function onSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => navigate(tab, value.trim().replace(/\s+/g, " ")), SEARCH_DELAY_MS);
  }

  function select(next: HistoryTab) {
    if (next === tab) return;
    if (timer.current) clearTimeout(timer.current);
    // A search drops with the tab; the lists the server rendered may be filtered, so it renders them again.
    const searched = search !== "" || initialSearch !== "";
    setTab(next);
    setSearch("");
    if (searched) {
      navigate(next, "");
      return;
    }
    try {
      window.history.replaceState(null, "", `${window.location.pathname}?${historyQuery(window.location.search, { tab: next, search: "" })}${window.location.hash}`);
    } catch {
      // The URL is a convenience; the tab still switches.
    }
  }

  return (
    <Section id="historial" title="Historial">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <TabBar
          label="Historial del vehículo"
          items={TABS}
          active={tab}
          onSelect={select}
          idPrefix="vehicle-history-tab"
          panelId="vehicle-history-panel"
          variant="segmented"
        />
        {link && (
          <Link
            key={tab}
            href={link.href}
            className="group inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-foreground outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/70 active:scale-[0.98] animate-in fade-in-0 duration-200 motion-reduce:animate-none max-sm:w-full max-sm:justify-center max-sm:bg-muted"
          >
            {link.label}
            <ArrowUpRight
              aria-hidden
              className="size-4 text-brand transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none"
            />
          </Link>
        )}
      </div>
      <div className="relative mt-3" role="search">
        <label htmlFor="vehicle-history-search" className="sr-only">
          {PLACEHOLDERS[tab].replace("…", "")}
        </label>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="vehicle-history-search"
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          maxLength={HISTORY_SEARCH_MAX}
          autoComplete="off"
          placeholder={PLACEHOLDERS[tab]}
          className="h-11 pr-9 pl-9 md:h-10"
        />
        {pending && (
          <Loader2 aria-hidden className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground motion-reduce:animate-none" />
        )}
      </div>
      <div
        id="vehicle-history-panel"
        role="tabpanel"
        aria-labelledby={`vehicle-history-tab-${tab}`}
        aria-busy={pending}
        className={cn("pt-2 transition-opacity duration-150", pending && "opacity-60")}
      >
        {panels[tab]}
      </div>
    </Section>
  );
}
