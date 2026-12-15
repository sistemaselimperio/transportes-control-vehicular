"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import type { CompanyOption } from "../domain/employee";
import { monthLabel, noveltyFiltersQuery, shiftMonth, type NoveltyFilters } from "../domain/novelty-filters";

const PATH = "/recursos-humanos/novedades";
const SEARCH_DELAY_MS = 300;

/**
 * The one filter bar of the novelties: month stepper, every-month toggle, search and company. Every change goes
 * straight to the URL (the page is server-rendered from it), the search after a short pause.
 */
export function NoveltyFilterBar({ companies, filters, currentMonth }: { companies: readonly CompanyOption[]; filters: NoveltyFilters; currentMonth: string }) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(filters);

  useEffect(() => {
    latest.current = filters;
  });
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function apply(next: Partial<NoveltyFilters>) {
    router.replace(`${PATH}?${noveltyFiltersQuery({ ...latest.current, ...next })}`, { scroll: false });
  }

  function onSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => apply({ search: value.trim() }), SEARCH_DELAY_MS);
  }

  const everyMonth = filters.month === null;
  const month = filters.month ?? currentMonth;
  const step = "size-11 md:size-10";

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_minmax(0,1fr)_16rem]" role="search">
      <div className="flex items-center gap-1.5 sm:col-span-2 lg:col-span-1">
        <Button type="button" variant="outline" size="icon" aria-label="Mes anterior" disabled={everyMonth} onClick={() => apply({ month: shiftMonth(month, -1) })} className={step}>
          <ChevronLeft aria-hidden />
        </Button>
        <span className={cn("num min-w-36 flex-1 text-center text-sm font-semibold", everyMonth && "text-muted-foreground")} aria-live="polite">
          {monthLabel(month)}
        </span>
        <Button type="button" variant="outline" size="icon" aria-label="Mes siguiente" disabled={everyMonth} onClick={() => apply({ month: shiftMonth(month, 1) })} className={step}>
          <ChevronRight aria-hidden />
        </Button>
        <Button type="button" variant={everyMonth ? "secondary" : "outline"} aria-pressed={everyMonth} onClick={() => apply({ month: everyMonth ? currentMonth : null })} className="h-11 px-4 md:h-10">
          Todos
        </Button>
      </div>
      <label className="relative block">
        <span className="sr-only">Buscar por nombre o cédula</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Buscar por nombre o cédula" className="h-11 pl-9 md:h-10" />
      </label>
      <label className="block">
        <span className="sr-only">Empresa</span>
        <NativeSelect value={filters.companyId} onChange={(e) => apply({ companyId: e.target.value })} className="h-11 md:h-10">
          <option value="">Todas las empresas</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </label>
    </div>
  );
}
