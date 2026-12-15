"use client";

import { CalendarClock, FileBadge, Paperclip, Plane, Plus, Stethoscope, UserMinus, UserPlus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { PageHeader } from "@/components/app/page-header";
import { SlideOver } from "@/components/app/slide-over";
import { TabBar } from "@/components/app/tab-bar";
import { buttonVariants } from "@/components/ui/button";
import { ActionMenu } from "@/modules/petty-cash/ui/action-menu";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { titleCase } from "@/modules/shared/domain/title-case";
import type { NoveltiesOverview } from "../application/novelty-queries";
import { CONTRACT_TYPE_LABELS, STATUS_LABELS, TERMINATION_LABELS } from "../domain/employee";
import { isFixedTerm } from "../domain/contract";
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
import { IncapacityForm, LeaveForm, LicenseForm, VacationForm } from "./novelty-forms";
import { NoveltyFilterBar } from "./novelty-filter-bar";
import { NOVELTY_CHIP, NoveltyList, type NoveltyColumn, type NoveltyListRow } from "./novelty-list";
import { NoveltyRowActions, type NoveltyContext } from "./novelty-row-actions";
import { StatusPill, incapacityTone, licenseTone, vacationTone } from "./novelty-table";
import { TerminationForm } from "./termination-form";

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
const range = (from: string, to: string) => `${date(from)} → ${date(to)}`;

/** Columns that give way on narrower screens, so a desktop never needs the sideways scroll. */
const BELOW_1366 = "max-[1365px]:hidden";
const BELOW_1440 = "max-[1439px]:hidden";

const TYPE: NoveltyColumn = { label: "Tipo", clip: "max-w-40" };
const DATES: NoveltyColumn = { label: "Fechas", num: true };
const DAYS: NoveltyColumn = { label: "Días", num: true };
const STATUS: NoveltyColumn = { label: "Estado" };

const COLUMNS: Record<TabKey, readonly NoveltyColumn[]> = {
  incapacidades: [TYPE, DATES, DAYS, STATUS],
  permisos: [TYPE, DATES, DAYS, { label: "Motivo", clip: "max-w-56", hide: BELOW_1440 }],
  vacaciones: [{ label: "Año", num: true, hide: BELOW_1366 }, DATES, DAYS, { label: "Destino", clip: "max-w-48", hide: BELOW_1440 }, STATUS],
  licencias: [TYPE, DATES, DAYS, { label: "Motivo", clip: "max-w-56", hide: BELOW_1440 }, STATUS],
  ingresos: [{ label: "Cargo", clip: "max-w-40" }, { label: "Empresa", clip: "max-w-32" }, { label: "Ingreso", num: true }, { label: "Contrato", hide: BELOW_1366 }, { ...STATUS, hide: BELOW_1440 }],
  retiros: [{ label: "Motivo" }, { label: "Salida", num: true }, { label: "Liquidación" }, { label: "Detalle", clip: "max-w-64", hide: BELOW_1440 }],
};

const EMPTY: Record<TabKey, string> = {
  incapacidades: "No hay incapacidades en este período.",
  permisos: "No hay permisos en este período.",
  vacaciones: "Aún no hay períodos de vacaciones registrados en este período.",
  licencias: "Aún no hay licencias registradas en este período.",
  ingresos: "No hay ingresos registrados en este período.",
  retiros: "No hay retiros en este período.",
};

const chip = (text: string) => (
  <span key={text} className={NOVELTY_CHIP}>
    {text}
  </span>
);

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
  const nameOf = (id: string) => employeeName.get(id) ?? "—";

  const rowActions = (target: Parameters<typeof NoveltyRowActions>[0]["target"], summary: string, leading?: ReactNode) => (
    <NoveltyRowActions target={target} summary={summary} context={context} onDone={flash} compact leading={leading} />
  );

  const incapacities: NoveltyListRow[] = overview.incapacities.map((i) => {
    const status = incapacityStatus(i, today);
    const type = INCAPACITY_LABELS[i.type] ?? i.type;
    const pill = <StatusPill tone={incapacityTone(status)}>{status}</StatusPill>;
    const certificate = i.certificatePath ? (
      <a href={`/api/recursos-humanos/incapacidades/${i.id}/certificado`} target="_blank" rel="noreferrer" title="Ver certificado" aria-label="Ver certificado" className={buttonVariants({ variant: "outline", size: "sm", className: "size-9 p-0 md:size-8" })}>
        <Paperclip aria-hidden />
      </a>
    ) : undefined;
    return {
      id: i.id,
      employeeId: i.employeeId,
      name: nameOf(i.employeeId),
      cells: [type, range(i.startDate, i.endDate), i.days, pill],
      card: { subtitle: type, status: pill, chips: [chip(range(i.startDate, i.endDate)), chip(`${i.days} d`)] },
      actions: rowActions({ kind: "incapacity", record: i }, `${type} · ${range(i.startDate, i.endDate)}`, certificate),
    };
  });

  const leaves: NoveltyListRow[] = overview.leaves.map((l) => {
    const type = LEAVE_LABELS[l.type] ?? l.type;
    return {
      id: l.id,
      employeeId: l.employeeId,
      name: nameOf(l.employeeId),
      cells: [type, range(l.startDate, l.endDate), l.days, l.reason],
      card: { subtitle: [type, l.reason].filter(Boolean).join(" · "), chips: [chip(range(l.startDate, l.endDate)), chip(`${l.days} d`)] },
      actions: rowActions({ kind: "leave", record: l }, `${type} · ${date(l.startDate)} · ${l.days} días`),
    };
  });

  const vacations: NoveltyListRow[] = overview.vacations.map((v) => {
    const status = vacationStatus(v, today);
    const pill = <StatusPill tone={vacationTone(status)}>{status}</StatusPill>;
    return {
      id: v.id,
      employeeId: v.employeeId,
      name: nameOf(v.employeeId),
      cells: [v.year, range(v.startDate, v.endDate), v.days, v.destination ?? "—", pill],
      card: { subtitle: `Vacaciones ${v.year}${v.destination ? ` · ${v.destination}` : ""}`, status: pill, chips: [chip(range(v.startDate, v.endDate)), chip(`${v.days} d`)] },
      actions: rowActions({ kind: "vacation", record: v }, `Vacaciones ${range(v.startDate, v.endDate)}`),
    };
  });

  const licenses: NoveltyListRow[] = overview.licenses.map((l) => {
    const status = licenseStatus(l, today);
    const type = LICENSE_LABELS[l.type] ?? l.type;
    const pill = <StatusPill tone={licenseTone(status)}>{status}</StatusPill>;
    return {
      id: l.id,
      employeeId: l.employeeId,
      name: nameOf(l.employeeId),
      cells: [type, range(l.startDate, l.endDate), l.days, l.reason, pill],
      card: { subtitle: [type, l.reason].filter(Boolean).join(" · "), status: pill, chips: [chip(range(l.startDate, l.endDate)), chip(`${l.days} d`)] },
      actions: rowActions({ kind: "license", record: l }, `${type} · ${range(l.startDate, l.endDate)}`),
    };
  });

  const hires: NoveltyListRow[] = overview.hires.map((e) => {
    const position = e.position ? titleCase(e.position) : "—";
    const company = (e.companyId && companyName.get(e.companyId)) || "—";
    const contract = CONTRACT_TYPE_LABELS[isFixedTerm(e) ? "fijo" : "indefinido"];
    const pill = <StatusPill tone={e.status === "activo" ? "ok" : "muted"}>{STATUS_LABELS[e.status] ?? e.status}</StatusPill>;
    return {
      id: e.id,
      employeeId: e.id,
      name: e.fullName,
      cells: [position, company, e.hireDate ? date(e.hireDate) : "—", contract, pill],
      card: { subtitle: e.position ? position : "Sin cargo", status: pill, chips: [chip(company), ...(e.hireDate ? [chip(date(e.hireDate))] : []), chip(contract)] },
    };
  });

  const terminations: NoveltyListRow[] = overview.terminations.map((t) => {
    const type = TERMINATION_LABELS[t.type] ?? t.type;
    const settlement = t.settlementPaid ? "Pagada" : "Pendiente";
    return {
      id: t.id,
      employeeId: t.employeeId,
      name: nameOf(t.employeeId),
      cells: [type, date(t.exitDate), settlement, t.reason ?? "—"],
      card: { subtitle: [type, t.reason].filter(Boolean).join(" · "), chips: [chip(date(t.exitDate)), chip(`Liquidación ${settlement.toLowerCase()}`)] },
    };
  });

  const ROWS: Record<TabKey, NoveltyListRow[]> = { incapacidades: incapacities, permisos: leaves, vacaciones: vacations, licencias: licenses, ingresos: hires, retiros: terminations };
  const TAB_LABELS: Record<TabKey, string> = { incapacidades: "Incapacidades", permisos: "Permisos", vacaciones: "Vacaciones", licencias: "Licencias", ingresos: "Ingresos", retiros: "Retiros" };

  return (
    <section className="space-y-5">
      <PageHeader
        title="Novedades"
        actions={
          <ActionMenu
            label="Nueva novedad"
            button={{ text: "Nueva novedad", icon: Plus }}
            items={[
              { label: "Incapacidad", icon: Stethoscope, onSelect: () => setCreating("incapacity") },
              { label: "Permiso", icon: CalendarClock, onSelect: () => setCreating("leave") },
              { label: "Vacaciones", icon: Plane, onSelect: () => setCreating("vacation") },
              { label: "Licencia", icon: FileBadge, onSelect: () => setCreating("license") },
              { label: "Ingreso", icon: UserPlus, onSelect: () => setCreating("hire") },
              { label: "Retiro", icon: UserMinus, onSelect: () => setCreating("termination") },
            ]}
          />
        }
      />

      <HolidaySyncNotice years={overview.missingHolidayYears} onDone={flash} />

      <NoveltyFilterBar companies={companies} filters={filters} currentMonth={today.slice(0, 7)} />

      <TabBar
        label="Tipos de novedad"
        items={(Object.keys(TAB_LABELS) as TabKey[]).map((key) => ({ key, label: TAB_LABELS[key], count: ROWS[key].length }))}
        active={tab}
        onSelect={setTab}
        idPrefix="novelties-tab"
        panelId="novelties-panel"
      />

      <div role="tabpanel" id="novelties-panel" aria-labelledby={`novelties-tab-${tab}`}>
        <NoveltyList caption={TAB_LABELS[tab]} columns={COLUMNS[tab]} rows={ROWS[tab]} empty={EMPTY[tab]} />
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
