"use client";

import { Download, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { PageHeader } from "@/components/app/page-header";
import { SlideOver } from "@/components/app/slide-over";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { contractAlerts, isFixedTerm } from "../domain/contract";
import { CONTRACT_TYPE_LABELS, type CompanyOption, type ImportBatchRecord } from "../domain/employee";
import type { EmployeeFilters, EmployeeListRow } from "../domain/employee-list";
import { AlertBadge, EmployeeStatusBadge } from "./employee-badges";
import { EmployeeForm } from "./employee-form";
import { EmployeeImport } from "./employee-import";
import { HrSectionNav } from "./hr-section-nav";

const OPEN_LINK =
  "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50";

const LIST_PATH = "/recursos-humanos/empleados";
const EXPORT_PATH = "/api/recursos-humanos/empleados/exportar";

/** The query string of the filters, in the names the list and the export route both read. */
function filterQuery(filters: EmployeeFilters): string {
  const params = new URLSearchParams({ tipo: "seleccion" });
  if (filters.search) params.set("q", filters.search);
  if (filters.companyId) params.set("empresa", filters.companyId);
  if (filters.status !== "todos") params.set("estado", filters.status);
  if (filters.onlyAlerts) params.set("alertas", "1");
  return params.toString();
}

/** Contract type, with the end date for a fixed term. */
function contractText(row: EmployeeListRow): string {
  const label = CONTRACT_TYPE_LABELS[row.contractType] ?? row.contractType;
  return isFixedTerm(row) && row.contractEndDate ? `${label} · hasta ${formatDisplayDate(row.contractEndDate)}` : label;
}

/** Employees list: search, company and status filters, contract alerts and the entry points to create and import. */
export function EmployeesView({
  rows,
  total,
  companies,
  filters,
  today,
  batches,
}: {
  rows: readonly EmployeeListRow[];
  total: number;
  companies: readonly CompanyOption[];
  filters: EmployeeFilters;
  today: string;
  batches: readonly ImportBatchRecord[];
}) {
  const [creating, setCreating] = useState(false);
  const { message, flash } = useFlashMessage();
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  const filtered = rows.length !== total;

  return (
    <section className="space-y-5">
      <HrSectionNav current="/recursos-humanos/empleados" />
      <PageHeader
        title="Empleados"
        description={filtered ? `${rows.length} de ${total} empleados según los filtros.` : `${total} empleados.`}
        actions={
          <>
            <a href={`${EXPORT_PATH}?${filterQuery(filters)}`} download className={buttonVariants({ variant: "outline", className: "h-11 gap-2 px-4 md:h-10" })}>
              <Download aria-hidden />
              {filtered || filters.search ? "Exportar selección" : "Exportar"}
            </a>
            <a href={EXPORT_PATH} download className={buttonVariants({ variant: "outline", className: "h-11 gap-2 px-4 md:h-10" })}>
              <Download aria-hidden />
              Exportar base
            </a>
            <EmployeeImport batches={batches} onDone={flash} />
            <Button className="h-11 px-4 md:h-10" onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              Nuevo empleado
            </Button>
          </>
        }
      />

      {/* A plain GET form: the filters live in the URL, so a list can be shared and reloaded. */}
      <form method="get" action={LIST_PATH} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_auto_auto]" role="search">
        <label className="relative block">
          <span className="sr-only">Buscar por nombre o cédula</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name="q" type="search" defaultValue={filters.search} placeholder="Buscar por nombre o cédula" className="h-11 pl-9 md:h-10" />
        </label>
        <label className="block">
          <span className="sr-only">Empresa</span>
          <NativeSelect name="empresa" defaultValue={filters.companyId} className="h-11 md:h-10">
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
          <NativeSelect name="estado" defaultValue={filters.status} className="h-11 md:h-10">
            <option value="todos">Todos los estados</option>
            <option value="activo">Activos</option>
            <option value="retirado">Retirados</option>
          </NativeSelect>
        </label>
        <label className="flex h-11 items-center gap-2 text-sm md:h-10">
          <input type="checkbox" name="alertas" value="1" defaultChecked={filters.onlyAlerts} className="size-4 accent-primary" />
          Solo con alertas
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" className="h-11 px-4 md:h-10">
            Filtrar
          </Button>
          {(filters.search || filters.companyId || filters.status !== "todos" || filters.onlyAlerts) && (
            <Link href={LIST_PATH} className={buttonVariants({ variant: "ghost", className: "h-11 px-4 md:h-10" })}>
              Limpiar
            </Link>
          )}
        </div>
      </form>

      {rows.length === 0 ? (
        <div className="panel p-6 text-center md:p-10">
          <h2 className="text-lg font-semibold">{total === 0 ? "Aún no hay empleados" : "Ningún empleado cumple los filtros"}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {total === 0 ? "Crea el primero o importa el listado desde un Excel." : "Prueba con otra búsqueda o limpia los filtros."}
          </p>
        </div>
      ) : (
        <>
          <ul className="grid gap-3 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className={cn("relative space-y-2 rounded-2xl border bg-card p-4 shadow-soft", r.status === "retirado" && "opacity-75")}>
                <div className="flex items-start justify-between gap-2">
                  <Link href={`${LIST_PATH}/${r.id}`} className={cn("min-w-0 text-base font-semibold", OPEN_LINK)}>
                    {r.fullName}
                  </Link>
                  <EmployeeStatusBadge status={r.status} />
                </div>
                <p className="text-sm text-muted-foreground">
                  <span className="num">{r.cedula}</span> · {r.position ?? "Sin cargo"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {(r.companyId && companyName.get(r.companyId)) || "Sin empresa"} · {contractText(r)}
                </p>
                <div className="flex flex-wrap gap-1.5 empty:hidden">
                  {contractAlerts(r, today).map((a) => (
                    <AlertBadge key={a.kind} alert={a} />
                  ))}
                </div>
              </li>
            ))}
          </ul>

          <div className="panel hidden overflow-x-auto md:block">
            <table className="w-full min-w-[56rem] text-sm">
              <caption className="sr-only">Empleados</caption>
              <thead>
                <tr className="border-b bg-muted/60 text-left">
                  {["Nombre", "Cédula", "Empresa", "Cargo", "Ingreso", "Contrato", "Estado", "Alertas"].map((h) => (
                    <th key={h} scope="col" className="micro-label px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id} className={cn("relative hover:bg-muted/50", r.status === "retirado" && "text-muted-foreground")}>
                    <td className="px-4 py-3.5">
                      <Link href={`${LIST_PATH}/${r.id}`} className={cn("font-medium text-foreground hover:underline", OPEN_LINK)}>
                        {r.fullName}
                      </Link>
                    </td>
                    <td className="num px-4 py-3.5">{r.cedula}</td>
                    <td className="px-4 py-3.5">{(r.companyId && companyName.get(r.companyId)) || "—"}</td>
                    <td className="px-4 py-3.5">{r.position ?? "—"}</td>
                    <td className="num px-4 py-3.5">{r.hireDate ? formatDisplayDate(r.hireDate) : "—"}</td>
                    <td className="px-4 py-3.5">{contractText(r)}</td>
                    <td className="px-4 py-3.5">
                      <EmployeeStatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {contractAlerts(r, today).map((a) => (
                          <AlertBadge key={a.kind} alert={a} />
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <FlashMessage message={message} />

      <SlideOver open={creating} onOpenChange={setCreating} wide title="Nuevo empleado" description="Los campos con * son obligatorios.">
        <EmployeeForm
          companies={companies}
          onCancel={() => setCreating(false)}
          onDone={(msg) => {
            flash(msg);
            setCreating(false);
          }}
        />
      </SlideOver>
    </section>
  );
}
