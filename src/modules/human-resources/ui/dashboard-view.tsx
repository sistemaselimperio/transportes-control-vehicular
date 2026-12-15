import { Activity, CalendarClock, ChevronDown, Palmtree, UserMinus, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import type { DashboardView as DashboardData } from "../application/dashboard-queries";
import { contractRenewalLabel } from "../domain/contract";
import { INCAPACITY_LABELS, vacationStatus } from "../domain/novelty";

const EMPLOYEES = "/recursos-humanos/empleados";
const VISIBLE_ROWS = 5;

type IconType = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

function Stat({ icon: Icon, label, value }: { icon: IconType; label: string; value: number }) {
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

function Card({ icon: Icon, title, count, note, empty, children }: { icon: IconType; title: string; count: number; note?: ReactNode; empty: string; children: ReactNode }) {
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

/** The first rows of a list, the rest behind a "Ver N más" toggle so a long list does not push the page down. */
function Collapsible({ rows }: { rows: ReactNode[] }) {
  return (
    <>
      {rows.slice(0, VISIBLE_ROWS)}
      {rows.length > VISIBLE_ROWS && (
        <li className="pt-1">
          <details className="smooth-details group">
            <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 rounded-md py-2 text-sm font-medium text-brand transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Ver {rows.length - VISIBLE_ROWS} más</span>
              <span className="hidden group-open:inline">Ver menos</span>
              <ChevronDown className="size-4 transition-transform duration-300 group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="divide-y border-t">{rows.slice(VISIBLE_ROWS)}</ul>
          </details>
        </li>
      )}
    </>
  );
}

/** One person on one line: uppercase name and position, a tag, the date(s) on the right, an optional days box and "Ver". */
function PersonRow({ id, name, position, tag, date, days, note }: { id: string; name: string; position: string | null; tag?: string | null; date: ReactNode; days?: number; note?: string | null }) {
  return (
    <li className="flex flex-col gap-1 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`${EMPLOYEES}/${id}`} className="font-medium uppercase underline-offset-4 hover:underline">
          {name}
        </Link>
        <span className="text-muted-foreground uppercase">{position ?? "Sin cargo"}</span>
        {tag && <span className="rounded-md bg-muted px-1.5 py-1 text-[11px] leading-none font-semibold">{tag}</span>}
        <span className="num ml-auto">{date}</span>
        {days !== undefined && <span className="num rounded-md border px-1.5 py-0.5 text-xs">{days} d</span>}
        <Link href={`${EMPLOYEES}/${id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Ver
        </Link>
      </div>
      {note && <p className="line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">{note}</p>}
    </li>
  );
}

const range = (start: string, end: string) => `${formatDisplayDate(start)} → ${formatDisplayDate(end)}`;

/** Principal: the state of the staff and the alerts that need attention today. All of it is computed on the server. */
export function DashboardView({ view }: { view: DashboardData }) {
  const { dashboard: d, companyNames, today } = view;
  const company = (id: string | null) => (id && companyNames[id]) || null;

  return (
    <section className="space-y-5">
      <PageHeader title="Principal" description="Estado general del personal y alertas que requieren tu atención." />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon={Users} label="Activos" value={d.active} />
        <Stat icon={UserMinus} label="Retirados" value={d.retired} />
        <Stat icon={Activity} label="Incapacidades hoy" value={d.activeIncapacities.length} />
      </div>

      <Card icon={CalendarClock} title="Contratos por vencer (próximos 40 días)" count={d.expiring.length} empty="Sin contratos por vencer en la ventana de alerta.">
        <Collapsible
          rows={d.expiring.map(({ employee: e, days, renewal }) => (
            <PersonRow key={e.id} id={e.id} name={e.fullName} position={e.position} tag={renewal && contractRenewalLabel(renewal)} date={formatDisplayDate(e.contractEndDate)} days={days} note={e.contractNote} />
          ))}
        />
      </Card>

      <Card icon={Activity} title="Incapacidades activas hoy" count={d.activeIncapacities.length} empty="Nadie está incapacitado hoy.">
        <Collapsible
          rows={d.activeIncapacities.map(({ employee: e, incapacity: i }) => (
            <PersonRow key={i.id} id={e.id} name={e.fullName} position={e.position} tag={INCAPACITY_LABELS[i.type] ?? i.type} date={range(i.startDate, i.endDate)} />
          ))}
        />
      </Card>

      <Card icon={Palmtree} title="Vacaciones hoy" count={d.vacationsToday.length} note={`Programadas: ${d.vacationsUpcoming}`} empty="Nadie está en vacaciones hoy.">
        <Collapsible
          rows={d.vacationsToday.map(({ employee: e, vacation: v }) => (
            <PersonRow key={v.id} id={e.id} name={e.fullName} position={e.position} tag={vacationStatus(v, today)} date={range(v.startDate, v.endDate)} days={v.days} />
          ))}
        />
      </Card>

      <Card
        icon={UserPlus}
        title="Ingresos esta quincena"
        count={d.currentHires.length}
        note={`${d.quincena.label}: ${formatDisplayDate(d.quincena.start)} — ${formatDisplayDate(d.quincena.end)}`}
        empty="Sin ingresos en esta quincena."
      >
        <Collapsible
          rows={d.currentHires.map((e) => (
            <PersonRow key={e.id} id={e.id} name={e.fullName} position={e.position} tag={company(e.companyId)} date={formatDisplayDate(e.hireDate)} />
          ))}
        />
      </Card>
    </section>
  );
}
