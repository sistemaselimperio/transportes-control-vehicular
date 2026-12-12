"use client";

import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { PageHeader } from "@/components/app/page-header";
import { SlideOver } from "@/components/app/slide-over";
import { TabBar } from "@/components/app/tab-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import type { NoveltiesOverview } from "../application/novelty-queries";
import { CONTRACT_TYPE_LABELS, STATUS_LABELS, TERMINATION_LABELS } from "../domain/employee";
import { isFixedTerm } from "../domain/contract";
import { shiftMonth } from "../domain/novelty-filters";
import {
  INCAPACITY_LABELS,
  LEAVE_LABELS,
  LICENSE_LABELS,
  incapacityStatus,
  licenseStatus,
  vacationStatus,
} from "../domain/novelty";
import { EmployeeForm } from "./employee-form";
import { HolidaySyncNotice } from "./holiday-sync-notice";
import { HrSectionNav } from "./hr-section-nav";
import { IncapacityForm, LeaveForm, LicenseForm, VacationForm } from "./novelty-forms";
import { NoveltyRowActions, type NoveltyContext } from "./novelty-row-actions";
import { NoveltyTable, StatusPill, incapacityTone, licenseTone, vacationTone } from "./novelty-table";
import { TerminationForm } from "./termination-form";

const PATH = "/recursos-humanos/novedades";
const EMPLOYEES_PATH = "/recursos-humanos/empleados";

type TabKey = "incapacidades" | "permisos" | "vacaciones" | "licencias" | "ingresos" | "retiros";
type Creating = "incapacity" | "leave" | "vacation" | "license" | "hire" | "termination" | null;

const CREATE_TITLES: Record<Exclude<Creating, null>, string> = {
  incapacity: "Registrar incapacidad",
  leave: "Registrar permiso",
  vacation: "Agregar período de vacaciones",
  license: "Agregar licencia",
  hire: "Nuevo empleado",
  termination: "Registrar retiro",
};

const date = (iso: string) => formatDisplayDate(iso);

/** The query string of a view of this page; blank filters are left out. */
function href(params: { mes: string; q: string; empresa: string }): string {
  const query = new URLSearchParams();
  query.set("mes", params.mes);
  if (params.q) query.set("q", params.q);
  if (params.empresa) query.set("empresa", params.empresa);
  return `${PATH}?${query.toString()}`;
}

/**
 * The history of novelties of every employee: incapacities, leaves, vacations, licenses, hires and
 * retirements of a month (or all of it), with the forms to register them for any employee.
 */
export function NoveltiesView({ overview }: { overview: NoveltiesOverview }) {
  const { filters, today, companies, employees, holidayDates } = overview;
  const [tab, setTab] = useState<TabKey>("incapacidades");
  const [creating, setCreating] = useState<Creating>(null);
  const { message, flash } = useFlashMessage();

  const employeeName = new Map(employees.map((e) => [e.id, e.fullName]));
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  const active = employees.filter((e) => e.status === "activo");
  const context: NoveltyContext = { holidayDates };
  const done = (msg: string) => {
    setCreating(null);
    flash(msg);
  };
  const close = () => setCreating(null);

  const currentMonth = today.slice(0, 7);
  const month = filters.month ?? currentMonth;
  const link = (mes: string) => href({ mes, q: filters.search, empresa: filters.companyId });

  const EmployeeLink = ({ id }: { id: string }) => (
    <Link href={`${EMPLOYEES_PATH}/${id}`} className="font-medium hover:underline">
      {employeeName.get(id) ?? "—"}
    </Link>
  );

  const create = (kind: Exclude<Creating, null>, label: string, primary = false) => (
    <Button type="button" variant={primary ? "default" : "outline"} className="h-11 px-4 md:h-10" onClick={() => setCreating(kind)}>
      {primary && <Plus aria-hidden />}
      {label}
    </Button>
  );

  return (
    <section className="space-y-5">
      <HrSectionNav current={PATH} />
      <PageHeader
        title="Novedades"
        description="Histórico completo de incapacidades, permisos, vacaciones, licencias, ingresos y retiros."
        actions={
          <>
            {create("incapacity", "Incapacidad", true)}
            {create("leave", "Permiso")}
            {create("vacation", "Vacaciones")}
            {create("license", "Licencia")}
            {create("hire", "Ingreso")}
            {create("termination", "Retiro")}
          </>
        }
      />

      <HolidaySyncNotice years={overview.missingHolidayYears} onDone={flash} />

      {/* A plain GET form: the filters live in the URL, so a view can be shared and reloaded. */}
      <form method="get" action={PATH} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_minmax(0,2fr)_1fr_auto]" role="search">
        <label className="block">
          <span className="sr-only">Mes</span>
          <Input name="mes" type="month" defaultValue={filters.month ?? ""} className="h-11 md:h-10" title="Déjalo vacío para ver todos los meses" />
        </label>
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
        <Button type="submit" variant="secondary" className="h-11 px-4 md:h-10">
          Filtrar
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Mes:</span>
        <Link href={link(shiftMonth(month, -1))} aria-label="Mes anterior" className={buttonVariants({ variant: "outline", size: "icon", className: "size-11 md:size-10" })}>
          <ChevronLeft aria-hidden />
        </Link>
        <span className="num min-w-24 text-center text-sm font-semibold">{filters.month ?? "Todos"}</span>
        <Link href={link(shiftMonth(month, 1))} aria-label="Mes siguiente" className={buttonVariants({ variant: "outline", size: "icon", className: "size-11 md:size-10" })}>
          <ChevronRight aria-hidden />
        </Link>
        <Link href={link(currentMonth)} className={buttonVariants({ variant: filters.month === currentMonth ? "secondary" : "outline", className: "h-11 px-4 md:h-10" })}>
          Mes actual
        </Link>
        <Link href={link("todos")} className={buttonVariants({ variant: filters.month === null ? "secondary" : "outline", className: "h-11 px-4 md:h-10" })}>
          Todos
        </Link>
      </div>

      <TabBar
        label="Tipos de novedad"
        items={[
          { key: "incapacidades" as const, label: "Incapacidades", count: overview.incapacities.length },
          { key: "permisos" as const, label: "Permisos", count: overview.leaves.length },
          { key: "vacaciones" as const, label: "Vacaciones", count: overview.vacations.length },
          { key: "licencias" as const, label: "Licencias", count: overview.licenses.length },
          { key: "ingresos" as const, label: "Ingresos", count: overview.hires.length },
          { key: "retiros" as const, label: "Retiros", count: overview.terminations.length },
        ]}
        active={tab}
        onSelect={setTab}
        idPrefix="novelties-tab"
        panelId="novelties-panel"
        chips
      />

      <div role="tabpanel" id="novelties-panel" aria-labelledby={`novelties-tab-${tab}`}>
        {tab === "incapacidades" && (
          <NoveltyTable caption="Incapacidades" headers={["Empleado", "Tipo", "Desde", "Hasta", "Días", "Estado", "Certificado", "Acciones"]} isEmpty={overview.incapacities.length === 0} empty="No hay incapacidades en este período." minWidth="56rem">
            {overview.incapacities.map((i) => {
              const status = incapacityStatus(i, today);
              return (
                <tr key={i.id}>
                  <td className="px-4 py-3">
                    <EmployeeLink id={i.employeeId} />
                  </td>
                  <td className="px-4 py-3">{INCAPACITY_LABELS[i.type] ?? i.type}</td>
                  <td className="num px-4 py-3">{date(i.startDate)}</td>
                  <td className="num px-4 py-3">{date(i.endDate)}</td>
                  <td className="num px-4 py-3">{i.days}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone={incapacityTone(status)}>{status}</StatusPill>
                  </td>
                  <td className="px-4 py-3">
                    {i.certificatePath ? (
                      <a href={`/api/recursos-humanos/incapacidades/${i.id}/certificado`} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                        Ver
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">Sin adjunto</span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <NoveltyRowActions target={{ kind: "incapacity", record: i }} summary={`${INCAPACITY_LABELS[i.type] ?? i.type} · ${date(i.startDate)} → ${date(i.endDate)}`} context={context} onDone={flash} />
                  </td>
                </tr>
              );
            })}
          </NoveltyTable>
        )}

        {tab === "permisos" && (
          <NoveltyTable caption="Permisos" headers={["Empleado", "Tipo", "Desde", "Hasta", "Días", "Motivo", "Acciones"]} isEmpty={overview.leaves.length === 0} empty="No hay permisos en este período." minWidth="52rem">
            {overview.leaves.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3">
                  <EmployeeLink id={l.employeeId} />
                </td>
                <td className="px-4 py-3">{LEAVE_LABELS[l.type] ?? l.type}</td>
                <td className="num px-4 py-3">{date(l.startDate)}</td>
                <td className="num px-4 py-3">{date(l.endDate)}</td>
                <td className="num px-4 py-3">{l.days}</td>
                <td className="px-4 py-3">{l.reason}</td>
                <td className="px-4 py-2">
                  <NoveltyRowActions target={{ kind: "leave", record: l }} summary={`${LEAVE_LABELS[l.type] ?? l.type} · ${date(l.startDate)} · ${l.days} días`} context={context} onDone={flash} />
                </td>
              </tr>
            ))}
          </NoveltyTable>
        )}

        {tab === "vacaciones" && (
          <NoveltyTable caption="Vacaciones" headers={["Empleado", "Año", "Desde", "Hasta", "Días", "Destino", "Estado", "Acciones"]} isEmpty={overview.vacations.length === 0} empty="Aún no hay períodos de vacaciones registrados en este período." minWidth="56rem">
            {overview.vacations.map((v) => {
              const status = vacationStatus(v, today);
              return (
                <tr key={v.id}>
                  <td className="px-4 py-3">
                    <EmployeeLink id={v.employeeId} />
                  </td>
                  <td className="num px-4 py-3">{v.year}</td>
                  <td className="num px-4 py-3">{date(v.startDate)}</td>
                  <td className="num px-4 py-3">{date(v.endDate)}</td>
                  <td className="num px-4 py-3">{v.days}</td>
                  <td className="px-4 py-3">{v.destination ?? "—"}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone={vacationTone(status)}>{status}</StatusPill>
                  </td>
                  <td className="px-4 py-2">
                    <NoveltyRowActions target={{ kind: "vacation", record: v }} summary={`Vacaciones ${date(v.startDate)} → ${date(v.endDate)}`} context={context} onDone={flash} />
                  </td>
                </tr>
              );
            })}
          </NoveltyTable>
        )}

        {tab === "licencias" && (
          <NoveltyTable caption="Licencias" headers={["Empleado", "Tipo", "Desde", "Hasta", "Días", "Motivo", "Estado", "Acciones"]} isEmpty={overview.licenses.length === 0} empty="Aún no hay licencias registradas en este período." minWidth="56rem">
            {overview.licenses.map((l) => {
              const status = licenseStatus(l, today);
              return (
                <tr key={l.id}>
                  <td className="px-4 py-3">
                    <EmployeeLink id={l.employeeId} />
                  </td>
                  <td className="px-4 py-3">{LICENSE_LABELS[l.type] ?? l.type}</td>
                  <td className="num px-4 py-3">{date(l.startDate)}</td>
                  <td className="num px-4 py-3">{date(l.endDate)}</td>
                  <td className="num px-4 py-3">{l.days}</td>
                  <td className="px-4 py-3">{l.reason}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone={licenseTone(status)}>{status}</StatusPill>
                  </td>
                  <td className="px-4 py-2">
                    <NoveltyRowActions target={{ kind: "license", record: l }} summary={`${LICENSE_LABELS[l.type] ?? l.type} · ${date(l.startDate)} → ${date(l.endDate)}`} context={context} onDone={flash} />
                  </td>
                </tr>
              );
            })}
          </NoveltyTable>
        )}

        {tab === "ingresos" && (
          <NoveltyTable caption="Ingresos" headers={["Empleado", "Cargo", "Empresa", "Fecha de ingreso", "Contrato", "Estado"]} isEmpty={overview.hires.length === 0} empty="No hay ingresos registrados en este período.">
            {overview.hires.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-3">
                  <EmployeeLink id={e.id} />
                </td>
                <td className="px-4 py-3">{e.position || "—"}</td>
                <td className="px-4 py-3">{(e.companyId && companyName.get(e.companyId)) || "—"}</td>
                <td className="num px-4 py-3">{e.hireDate ? date(e.hireDate) : "—"}</td>
                <td className="px-4 py-3">{CONTRACT_TYPE_LABELS[isFixedTerm(e) ? "fijo" : "indefinido"]}</td>
                <td className="px-4 py-3">
                  <StatusPill tone={e.status === "activo" ? "ok" : "muted"}>{STATUS_LABELS[e.status] ?? e.status}</StatusPill>
                </td>
              </tr>
            ))}
          </NoveltyTable>
        )}

        {tab === "retiros" && (
          <NoveltyTable caption="Retiros" headers={["Empleado", "Motivo", "Fecha de salida", "Liquidación", "Detalle"]} isEmpty={overview.terminations.length === 0} empty="No hay retiros en este período.">
            {overview.terminations.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3">
                  <EmployeeLink id={t.employeeId} />
                </td>
                <td className="px-4 py-3">{TERMINATION_LABELS[t.type] ?? t.type}</td>
                <td className="num px-4 py-3">{date(t.exitDate)}</td>
                <td className="px-4 py-3">{t.settlementPaid ? "Pagada" : "Pendiente"}</td>
                <td className="px-4 py-3">{t.reason ?? "—"}</td>
              </tr>
            ))}
          </NoveltyTable>
        )}
      </div>

      <FlashMessage message={message} />

      <SlideOver open={creating !== null} onOpenChange={(open) => !open && close()} wide={creating === "hire"} title={creating ? CREATE_TITLES[creating] : ""} description={creating === "hire" ? "Los campos con * son obligatorios." : undefined}>
        {creating === "incapacity" && <IncapacityForm employees={employees} holidayDates={holidayDates} onDone={done} onCancel={close} />}
        {creating === "leave" && <LeaveForm employees={employees} holidayDates={holidayDates} onDone={done} onCancel={close} />}
        {creating === "vacation" && <VacationForm employees={employees} holidayDates={holidayDates} onDone={done} onCancel={close} />}
        {creating === "license" && <LicenseForm employees={employees} holidayDates={holidayDates} onDone={done} onCancel={close} />}
        {creating === "hire" && <EmployeeForm companies={companies} onCancel={close} onDone={done} />}
        {creating === "termination" && <TerminationForm employees={active} today={today} onCancel={close} onDone={done} />}
      </SlideOver>
    </section>
  );
}
