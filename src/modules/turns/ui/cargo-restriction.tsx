"use client";

import { ChevronRight, ExternalLink, Search } from "lucide-react";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { coversAllRoads, findRoads, hasOtherHours, NO_RESTRICTIONS, restrictionHours, restrictionScope, roadLabel, type RestrictionData } from "../domain/cargo-restriction";
import { TurnSheet } from "./turn-sheet";

const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const LINK = `inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-brand underline-offset-4 hover:underline md:min-h-0 ${FOCUS}`;
const WEEKDAY = new Intl.DateTimeFormat("es-CO", { weekday: "long", timeZone: "UTC" });

const RestrictionContext = createContext<RestrictionData>(NO_RESTRICTIONS);

/** Every form and tab below reads the restrictions from here: the date it needs may be any. */
export function RestrictionProvider({ data, children }: { data: RestrictionData; children: ReactNode }) {
  return <RestrictionContext value={data}>{children}</RestrictionContext>;
}

export const useRestrictions = () => useContext(RestrictionContext);

/** "viernes 1 ene". */
export const restrictionDayLabel = (date: string): string => `${WEEKDAY.format(new Date(`${date}T00:00:00Z`))} ${formatShortDate(date)}`;

/** The road sign "no trucks". The words beside it always say what it means. */
export function NoTrucksSign({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("shrink-0 text-danger-foreground", className)}>
      <circle cx="16" cy="16" r="14" fill="var(--card)" stroke="currentColor" strokeWidth="3" />
      <g fill="var(--foreground)">
        <path d="M6.5 11.5h11v8h-11zM18.5 13.5h3.6l3.4 3.2v2.8h-7z" />
        <circle cx="10.5" cy="20.5" r="2" />
        <circle cx="21.5" cy="20.5" r="2" />
      </g>
      <path d="M6.2 6.2 25.8 25.8" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

/** The two lists of the bulletin, one at a time and one road per line, with a search over both. */
function RoadFinder({ roads, exemptRoads, partial }: { roads: readonly string[]; exemptRoads: readonly string[]; partial: boolean }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [list, setList] = useState<"restricted" | "exempt">("restricted");
  const lists = { restricted: findRoads(roads, query), exempt: findRoads(exemptRoads, query) };
  const shown = lists[list];
  const longest = [...roads, ...exemptRoads].map(roadLabel).reduce((a, b) => (b.length > a.length ? b : a), "");
  if (roads.length + exemptRoads.length === 0) return null;
  return (
    // As wide as the longest road of both lists, so that searching does not change the width.
    <div className="grid w-fit max-w-full grid-cols-[minmax(0,1fr)] gap-2">
      <p aria-hidden className="invisible -mb-2 h-0 overflow-hidden pr-9 pl-3 whitespace-nowrap">
        {longest}
      </p>
      {partial && <p className="text-muted-foreground">Esta es la lista general del boletín. Ese día solo aplica en las vías indicadas arriba.</p>}
      <div className="relative">
        <label htmlFor={id} className="sr-only">
          Buscar una vía o ciudad
        </label>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input id={id} type="search" autoComplete="off" placeholder="Buscar vía o ciudad" className="h-11 pl-8 md:h-9" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
      </div>
      <div role="group" aria-label="Lista de vías" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(
          [
            ["restricted", "Con restricción"],
            ["exempt", "Exceptuadas"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={list === key}
            onClick={() => setList(key)}
            className={cn("min-h-11 rounded-md px-2 font-medium transition-colors md:min-h-8 motion-reduce:transition-none", FOCUS, list === key ? "bg-card" : "text-muted-foreground hover:text-foreground")}
          >
            {label} ({lists[key].length})
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p role="status" className="py-3 text-center text-muted-foreground">
          {query.trim() ? `Ninguna vía de esta lista coincide con «${query.trim()}».` : "El boletín no trae vías en esta lista."}
        </p>
      ) : (
        // A road never wraps: the few that do not fit are read by moving the list sideways.
        <div tabIndex={0} role="region" aria-label="Vías" className={cn("max-h-64 overflow-auto overscroll-contain rounded-lg border", FOCUS)}>
          <ul className="w-max min-w-full divide-y">
            {shown.map((road) => (
              <li key={road} className="px-3 py-1.5 whitespace-nowrap">
                {road}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Everything the bulletin says about a day, in its own words. */
export function RestrictionDetail({ date }: { date: string }) {
  const { byDate, bulletins } = useRestrictions();
  const days = byDate[date] ?? [];
  const bulletin = days.length > 0 ? bulletins[days[0].bulletinId] : undefined;
  if (!bulletin) return null;
  return (
    <div className="space-y-4 text-left text-sm">
      {days.map((day, index) => (
        <div key={index} className="space-y-3">
          <div className="flex items-center gap-3">
            <NoTrucksSign className="size-12" />
            <div>
              <p className="num text-xl leading-7 font-semibold">{restrictionHours(day)}</p>
              <p className="text-muted-foreground">{restrictionScope(day.text)}</p>
            </div>
          </div>
          {day.text.split("\n").map((line, i) =>
            hasOtherHours(line) ? (
              <div key={i} className="rounded-lg bg-muted px-3 py-2">
                <p className="font-semibold">Otro horario</p>
                <p>{line}</p>
              </div>
            ) : (
              <p key={i}>{line}</p>
            ),
          )}
        </div>
      ))}
      <RoadFinder roads={bulletin.roads} exemptRoads={bulletin.exemptRoads} partial={!days.some((d) => coversAllRoads(d.text))} />
      <a href={bulletin.url} target="_blank" rel="noopener noreferrer" className={LINK}>
        <ExternalLink className="size-4" aria-hidden />
        Ver el boletín del Ministerio
      </a>
    </div>
  );
}

/** Non-blocking notice: a sign per restricted day; pressing one opens where it applies. Nothing when there is none. */
export function RestrictionNotice({ dates }: { dates: readonly string[] }) {
  const { byDate } = useRestrictions();
  const [open, setOpen] = useState(false);
  // Kept after closing, so that the window does not go blank while it fades out.
  const [selected, setSelected] = useState<string | null>(null);
  const restricted = dates.filter((date) => byDate[date]);
  if (restricted.length === 0) return null;
  return (
    <section aria-label="Restricción de carga" className="rounded-xl border bg-card p-1.5 text-sm">
      <h2 className="px-2 pt-1 pb-1.5 text-xs font-medium">Restricción de carga</h2>
      {/* One row that slides on phones, columns from there on. */}
      <div className="flex gap-1.5 overflow-x-auto sm:grid sm:grid-cols-[repeat(auto-fit,minmax(13.5rem,1fr))] sm:gap-0 sm:divide-x sm:overflow-visible">
        {restricted.map((date) => (
          <div key={date} className="flex min-w-56 flex-1 sm:min-w-0 sm:px-1">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setSelected(date);
                setOpen(true);
              }}
              className={cn("flex min-h-11 min-w-0 flex-1 items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted motion-reduce:transition-none", FOCUS, "focus-visible:-outline-offset-2")}
            >
              <NoTrucksSign className="mt-0.5 size-8" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span className="first-letter:uppercase inline-block">{restrictionDayLabel(date)}</span>
                  <ChevronRight className="size-3.5 shrink-0" aria-hidden />
                </span>
                {byDate[date].map((day, i) => (
                  <span key={i} className="block">
                    <span className="num block text-sm font-semibold tracking-tight">{restrictionHours(day)}</span>
                    <span className="block text-xs">{restrictionScope(day.text)}</span>
                  </span>
                ))}
              </span>
            </button>
          </div>
        ))}
      </div>
      {selected && (
        <TurnSheet open={open} onOpenChange={setOpen} variant="dialog" size="lg" title={`Restricción de carga, ${restrictionDayLabel(selected)}`}>
          <RestrictionDetail date={selected} />
        </TurnSheet>
      )}
    </section>
  );
}

/** What the admin has to check by hand in the bulletins. */
export function RestrictionReview() {
  const { review } = useRestrictions();
  if (review.length === 0) return null;
  return (
    <div role="status" className="space-y-1 rounded-xl border border-dashed bg-card px-3 py-2 text-sm">
      {review.map(({ url, text }) => (
        <p key={text} className="flex flex-wrap items-center gap-x-3">
          <span className="min-w-0">{text}</span>
          {url && (
            <a href={url} target="_blank" rel="noopener noreferrer" className={LINK}>
              Abrir el boletín
            </a>
          )}
        </p>
      ))}
    </div>
  );
}
