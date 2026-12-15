"use client";

import { Download, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { PageHeader } from "@/components/app/page-header";
import { SlideOver } from "@/components/app/slide-over";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { titleCase } from "@/modules/shared/domain/title-case";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { contractAlerts } from "../domain/contract";
import type { CompanyOption } from "../domain/employee";
import { contractSummary, employeeFiltersQuery, type EmployeeFilters, type EmployeeListRow } from "../domain/employee-list";
import { AlertBadge, EmployeeStatusBadge } from "./employee-badges";
import { EmployeeFilterBar } from "./employee-filter-bar";
import { EmployeeForm } from "./employee-form";

/** Columns that give way on narrower screens, so a desktop never needs the sideways scroll. */
const COLUMN_HIDE: Record<string, string> = { Cédula: "max-[1365px]:hidden", Ingreso: "max-[1399px]:hidden", Estado: "max-[1535px]:hidden" };

const OPEN_LINK = "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50";

const LIST_PATH = "/recursos-humanos/empleados";
const EXPORT_PATH = "/api/recursos-humanos/empleados/exportar";

const CHIP = "inline-flex items-center rounded-md bg-muted px-1.5 py-1 text-[11px] leading-none font-semibold whitespace-nowrap";

/** Employees list: auto-applied filters, one-line rows with contract alerts, the export of what is listed and the entry point to create. */
export function EmployeesView({ rows, companies, filters, today }: { rows: readonly EmployeeListRow[]; companies: readonly CompanyOption[]; filters: EmployeeFilters; today: string }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const { message, flash } = useFlashMessage();
  /** With Activos or Retirados every row has the same status, so the column would only repeat it. */
  const companyName = new Map(companies.map((c) => [c.id, c.name]));

  return (
    <section className="space-y-5">
      <PageHeader
        title="Empleados"
        description={`${rows.length} ${rows.length === 1 ? "empleado" : "empleados"}`}
        actions={
          <>
            <a href={`${EXPORT_PATH}?${employeeFiltersQuery(filters)}`} download className={buttonVariants({ variant: "outline", className: "h-11 gap-2 px-4 md:h-10" })}>
              <Download aria-hidden />
              Exportar
            </a>
            <Button className="h-11 px-4 md:h-10" onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              Nuevo
            </Button>
          </>
        }
      />

      <EmployeeFilterBar companies={companies} filters={filters} />

      {rows.length === 0 ? (
        <div className="panel p-6 text-center md:p-10">
          <h2 className="text-lg font-semibold">Ningún empleado cumple los filtros</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Prueba con otra búsqueda o limpia los filtros.</p>
        </div>
      ) : (
        <>
          <ul className="grid gap-2 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className={cn("relative space-y-1.5 rounded-2xl border bg-card px-3 py-3 shadow-soft", r.status === "retirado" && "opacity-75")}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Link href={`${LIST_PATH}/${r.id}`} className={cn("block truncate text-sm font-medium uppercase", OPEN_LINK)}>
                      {r.fullName}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">{r.position ? titleCase(r.position) : "Sin cargo"}</p>
                  </div>
                  <span className="shrink-0">
                    <EmployeeStatusBadge status={r.status} />
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className={cn(CHIP, "num")}>{r.cedula}</span>
                  <span className={CHIP}>{(r.companyId && companyName.get(r.companyId)) || "Sin empresa"}</span>
                  <span className={cn(CHIP, "num")}>{contractSummary(r)}</span>
                  {contractAlerts(r, today).map((a) => (
                    <AlertBadge key={a.kind} alert={a} />
                  ))}
                </div>
              </li>
            ))}
          </ul>

          {/* Like the fleet table: the wrapper scrolls both ways, the header sticks to the top and the name to the left. */}
          <div className="panel hidden max-h-[calc(100dvh-15rem)] overflow-auto p-0 md:block">
            <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
              <caption className="sr-only">Empleados</caption>
              <thead>
                <tr className="text-left">
                  {["Nombre", "Cédula", "Empresa", "Cargo", "Ingreso", "Contrato", "Estado", "Alertas"].map((h, i) => (
                    <th key={h} scope="col" className={cn("micro-label sticky top-0 border-b bg-muted px-3 py-3 font-medium whitespace-nowrap", i === 0 ? "left-0 z-20 border-r" : "z-10", COLUMN_HIDE[h])}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="[&_td]:border-b">
                {rows.map((r) => (
                  <tr key={r.id} onClick={() => router.push(`${LIST_PATH}/${r.id}`)} className={cn("group cursor-pointer hover:bg-muted/50", r.status === "retirado" && "text-muted-foreground")}>
                    <td className="sticky left-0 z-[5] border-r bg-card px-3 py-3 group-hover:bg-muted">
                      <Link href={`${LIST_PATH}/${r.id}`} className="block font-medium whitespace-nowrap text-foreground uppercase hover:underline">
                        {r.fullName}
                      </Link>
                    </td>
                    <td className={cn("num px-3 py-3 whitespace-nowrap", COLUMN_HIDE.Cédula)}>{r.cedula}</td>
                    <td className="max-w-32 truncate px-3 py-3 whitespace-nowrap" title={(r.companyId && companyName.get(r.companyId)) || undefined}>
                      {(r.companyId && companyName.get(r.companyId)) || "—"}
                    </td>
                    <td className="max-w-40 truncate px-3 py-3 whitespace-nowrap text-muted-foreground" title={r.position ? titleCase(r.position) : undefined}>
                      {r.position ? titleCase(r.position) : "—"}
                    </td>
                    <td className={cn("num px-3 py-3 whitespace-nowrap", COLUMN_HIDE.Ingreso)}>{r.hireDate ? formatDisplayDate(r.hireDate) : "—"}</td>
                    <td className="num px-3 py-3 whitespace-nowrap">{contractSummary(r)}</td>
                    <td className={cn("px-3 py-3", COLUMN_HIDE.Estado)}>
                      <EmployeeStatusBadge status={r.status} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex gap-1.5">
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
