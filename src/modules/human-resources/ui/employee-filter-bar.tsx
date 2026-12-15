"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { CompanyOption } from "../domain/employee";
import { employeeFiltersQuery, type EmployeeFilters } from "../domain/employee-list";

const LIST_PATH = "/recursos-humanos/empleados";
const SEARCH_DELAY_MS = 300;

/** The list filters; every change goes straight to the URL (the page is server-rendered from it), the search after a short pause. */
export function EmployeeFilterBar({ companies, filters }: { companies: readonly CompanyOption[]; filters: EmployeeFilters }) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(filters);

  useEffect(() => {
    latest.current = filters;
  });
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function apply(next: Partial<EmployeeFilters>) {
    const query = employeeFiltersQuery({ ...latest.current, ...next });
    router.replace(query ? `${LIST_PATH}?${query}` : LIST_PATH, { scroll: false });
  }

  function onSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => apply({ search: value.trim() }), SEARCH_DELAY_MS);
  }

  const active = Boolean(filters.search || search || filters.companyId || filters.status !== "activo" || filters.onlyAlerts);

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_16rem_9rem_auto_auto]" role="search">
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
      <label className="block">
        <span className="sr-only">Estado</span>
        <NativeSelect value={filters.status} onChange={(e) => apply({ status: e.target.value as EmployeeFilters["status"] })} className="h-11 md:h-10">
          <option value="activo">Activos</option>
          <option value="retirado">Retirados</option>
          <option value="todos">Todos</option>
        </NativeSelect>
      </label>
      <label className="flex h-11 items-center gap-2 text-sm md:h-10">
        <input type="checkbox" checked={filters.onlyAlerts} onChange={(e) => apply({ onlyAlerts: e.target.checked })} className="size-4 accent-primary" />
        Solo con alertas
      </label>
      {active && (
        <Link href={LIST_PATH} scroll={false} onClick={() => setSearch("")} className={buttonVariants({ variant: "ghost", className: "h-11 px-4 md:h-10" })}>
          Limpiar
        </Link>
      )}
    </div>
  );
}
