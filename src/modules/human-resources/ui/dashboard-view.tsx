import { Activity, BriefcaseBusiness, CalendarClock, DoorOpen, Palmtree, UserMinus, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import type { DashboardView as DashboardData } from "../application/dashboard-queries";
import { contractRenewalLabel } from "../domain/contract";
import { INCAPACITY_LABELS, vacationStatus } from "../domain/novelty";
import { DashboardCalendar } from "./dashboard-calendar";
import { HrSectionNav } from "./hr-section-nav";

const EMPLOYEES = "/recursos-humanos/empleados";

function Stat({ icon: Icon, label, value }: { icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; label: string; value: number }) {
  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="micro-label">{label}</p>
        <Icon className="size-4 text-muted-foreground" aria-hidden />
      </div>
      <p className="num mt-3 text-3xl font-semibold">{value}</p>
    </div>
  );
}

function Card({ icon: Icon, title, count, note, empty, children }: { icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; title: string; count: number; note?: ReactNode; empty: string; children: ReactNode }) {
  return (
    <section className="panel p-4">
      <header className="flex items-center gap-2">
        <Icon className="size-4" aria-hidden />
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="num ml-auto rounded-md bg-muted px-2 py-0.5 text-xs font-semibold">{count}</span>
      </header>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      {count === 0 ? <p className="mt-3 text-sm text-muted-foreground">{empty}</p> : <ul className="mt-3 divide-y">{children}</ul>}
    </section>
  );
}

const Person = ({ id, name }: { id: string; name: string }) => (
  <Link href={`${EMPLOYEES}/${id}`} className="font-medium underline-offset-4 hover:underline">
    {name}
  </Link>
);

/** Principal: the state of the staff and the alerts that need attention today. All of it is computed on the server. */
export function DashboardView({ view }: { view: DashboardData }) {
  const { dashboard: d, calendar, companyNames, today } = view;
  const company = (id: string | null) => (id && companyNames[id]) || "—";

  return (
    <section className="space-y-5">
      <HrSectionNav current="/recursos-humanos" />
      <PageHeader title="Principal" description="Estado general del personal y alertas que requieren tu atención." />

      <div className="grid gap-5 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={Users} label="Activos" value={d.active} />
            <Stat icon={UserMinus} label="Retirados" value={d.retired} />
            <Stat icon={BriefcaseBusiness} label="Empresas" value={d.companyCount} />
            <Stat icon={Activity} label="Incapacidades hoy" value={d.activeIncapacities.length} />
          </div>

          <Card icon={CalendarClock} title="Contratos por vencer (próximos 40 días)" count={d.expiring.length} empty="Sin contratos por vencer en la ventana de alerta.">
            {d.expiring.map(({ employee, days, renewal }) => (
              <li key={employee.id} className="flex flex-col gap-1 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Person id={employee.id} name={employee.fullName} />
                  <span className="text-muted-foreground">{employee.position ?? "Sin cargo"}</span>
                  {renewal && <span className="rounded-md bg-muted px-1.5 py-1 text-[11px] leading-none font-semibold">{contractRenewalLabel(renewal)}</span>}
                  <span className="num ml-auto">{formatDisplayDate(employee.contractEndDate)}</span>
                  <span className="num rounded-md border px-1.5 py-0.5 text-xs">{days} d</span>
                  <Link href={`${EMPLOYEES}/${employee.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Renovar
                  </Link>
                </div>
                {employee.contractNote && <p className="line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">{employee.contractNote}</p>}
              </li>
            ))}
          </Card>

          <Card icon={UserPlus} title="Ingresos esta quincena" count={d.currentHires.length} note={`${d.quincena.label}: ${formatDisplayDate(d.quincena.start)} — ${formatDisplayDate(d.quincena.end)}`} empty="Sin ingresos en esta quincena.">
            {d.currentHires.slice(0, 3).map((e) => (
              <HireRow key={e.id} employee={e} company={company(e.companyId)} />
            ))}
            {d.currentHires.length > 3 && (
              <li className="py-2">
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-brand">Ver {d.currentHires.length - 3} más</summary>
                  <ul className="mt-2 divide-y">
                    {d.currentHires.slice(3).map((e) => (
                      <HireRow key={e.id} employee={e} company={company(e.companyId)} />
                    ))}
                  </ul>
                </details>
              </li>
            )}
          </Card>

          <Card icon={Activity} title="Incapacidades activas hoy" count={d.activeIncapacities.length} empty="Nadie está incapacitado hoy.">
            {d.activeIncapacities.map(({ employee, incapacity }) => (
              <li key={incapacity.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <Person id={employee.id} name={employee.fullName} />
                <span className="text-muted-foreground">{INCAPACITY_LABELS[incapacity.type] ?? incapacity.type}</span>
                <span className="num ml-auto">
                  {formatDisplayDate(incapacity.startDate)} → {formatDisplayDate(incapacity.endDate)}
                </span>
              </li>
            ))}
          </Card>

          <Card icon={Palmtree} title="Vacaciones hoy" count={d.vacationsToday.length} note={`En vacaciones hoy: ${d.vacationsToday.length} · Programadas: ${d.vacationsUpcoming}`} empty="Nadie está en vacaciones hoy.">
            {d.vacationsToday.map(({ employee, vacation }) => (
              <li key={vacation.id} className="flex flex-col gap-1 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Person id={employee.id} name={employee.fullName} />
                  <span className="rounded-md bg-warn/60 px-1.5 py-1 text-[11px] leading-none font-semibold text-warn-foreground">{vacationStatus(vacation, today)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatDisplayDate(vacation.startDate)} → {formatDisplayDate(vacation.endDate)} · {vacation.days} días · {company(employee.companyId)}
                </p>
              </li>
            ))}
          </Card>

          <Card icon={DoorOpen} title="Salidas próximas (30 días)" count={d.upcomingExits.length} empty="Sin salidas programadas.">
            {d.upcomingExits.map(({ employee, days }) => (
              <li key={employee.id} className="flex items-center gap-3 py-2 text-sm">
                <Person id={employee.id} name={employee.fullName} />
                <span className="num ml-auto">{formatDisplayDate(employee.exitDate)}</span>
                <span className="num rounded-md border px-1.5 py-0.5 text-xs">{days} d</span>
              </li>
            ))}
          </Card>
        </div>

        <div className="space-y-4">
          <DashboardCalendar events={calendar} today={today} />
          <div className="panel p-4 text-sm">
            <p className="font-semibold">Novedades del mes</p>
            <ul className="mt-2 space-y-1 text-muted-foreground">
              <li className="flex justify-between">
                <span>Incapacidades registradas</span>
                <strong className="num text-foreground">{d.monthIncapacities}</strong>
              </li>
              <li className="flex justify-between">
                <span>Permisos registrados</span>
                <strong className="num text-foreground">{d.monthLeaves}</strong>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function HireRow({ employee: e, company }: { employee: DashboardData["dashboard"]["currentHires"][number]; company: string }) {
  return (
    <li className="flex flex-col gap-0.5 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <Person id={e.id} name={e.fullName} />
        <span className="num text-muted-foreground">{formatDisplayDate(e.hireDate)}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="num">{e.cedula}</span> · {e.position ?? "Sin cargo"} · {company}
      </p>
    </li>
  );
}
