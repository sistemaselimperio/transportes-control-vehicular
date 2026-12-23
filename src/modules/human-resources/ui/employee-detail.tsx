"use client";

import { ArrowLeft, DoorOpen, FileDown, Pencil } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { SantaHat } from "@/components/app/christmas-decor";
import { SlideOver } from "@/components/app/slide-over";
import { TabBar } from "@/components/app/tab-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ActionMenu, type ActionMenuItem } from "@/modules/petty-cash/ui/action-menu";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { titleCase } from "@/modules/shared/domain/title-case";
import { contractAlerts, contractRenewalLabel, contractRenewalStatus, isFixedTerm } from "../domain/contract";
import { ACCOUNT_TYPE_LABELS, CONTRACT_TYPE_LABELS, GENDER_LABELS, ID_TYPE_LABELS, TERMINATION_LABELS, type CompanyOption, type EmployeeRecord, type TerminationRecord } from "../domain/employee";
import { EMPLOYEE_TABS, EMPLOYEE_TAB_LABELS, fieldValue, initialsOf, sortNewestFirst, type EmployeeTab } from "../domain/employee-detail-tabs";
import { AlertBadge, EmployeeStatusBadge } from "./employee-badges";
import type { EmployeeNoveltiesView } from "../application/novelty-queries";
import { EmployeeForm } from "./employee-form";
import { EmployeeNovelties } from "./employee-novelties";
import { RecordList, RecordRow, StatusPill } from "./novelty-table";
import { TerminationForm } from "./termination-form";

const flash = (message: string) => void toast.success(message);

function Datum({ label, value, wide }: { label: string; value: string | null | undefined; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-full")}>
      <dt className="micro-label">{label}</dt>
      <dd className="mt-1 text-sm font-medium break-words whitespace-pre-line">{fieldValue(value)}</dd>
    </div>
  );
}

const GROUP_COLUMNS = {
  wide: "sm:grid-cols-3 lg:grid-cols-4",
  side: "xl:grid-cols-1",
} as const;

/** A titled block of fields: 2 columns on phones, more as `columns` allows (`side` stacks them in the narrow column). */
function Group({ title, children, columns }: { title: string; children: ReactNode; columns?: keyof typeof GROUP_COLUMNS }) {
  return (
    <section className="panel">
      <h2 className="plate-head micro-label">{title}</h2>
      <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-3 p-4", columns && GROUP_COLUMNS[columns])}>{children}</dl>
    </section>
  );
}

/** One emergency contact as a single sub-block, so "Parentesco" and "Teléfono" read as theirs. */
function Contact({ title, name, relationship, phone }: { title: string; name: string | null; relationship: string | null; phone: string | null }) {
  return (
    <div className="col-span-full grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-border [&:not(:first-child)]:pt-3">
      <Datum label={title} value={name} />
      <Datum label="Parentesco" value={relationship} />
      <Datum label="Teléfono" value={phone} />
    </div>
  );
}

const date = (iso: string | null) => (iso ? formatDisplayDate(iso) : null);

/**
 * The file of one employee: a header with the essentials and one level of tabs. "Datos" groups the
 * personal data, contract, social security, payroll account, emergency contacts and notes; the other
 * tabs hold the novelties and the retirements. The tab lives in the `tab` search param.
 */
export function EmployeeDetail({
  employee: e,
  terminations,
  companies,
  today,
  novelties,
  initialTab,
}: {
  employee: EmployeeRecord;
  terminations: readonly TerminationRecord[];
  companies: readonly CompanyOption[];
  today: string;
  novelties: EmployeeNoveltiesView;
  initialTab: EmployeeTab;
}) {
  const [tab, setTab] = useState<EmployeeTab>(initialTab);
  const [editing, setEditing] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const company = companies.find((c) => c.id === e.companyId)?.name ?? null;
  const renewal = contractRenewalStatus(e);
  const alerts = contractAlerts(e, today);
  const active = e.status === "activo";
  const retirements = useMemo(() => sortNewestFirst(terminations, (t) => t.exitDate), [terminations]);

  function selectTab(next: EmployeeTab) {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url);
    } catch {
      // The URL is a convenience; the tab still switches.
    }
  }

  /** The Excel is a file download, so it goes through a throwaway link instead of a client navigation. */
  function downloadSheet() {
    const link = document.createElement("a");
    link.href = `/api/recursos-humanos/empleados/${e.id}/exportar?anio=${novelties.year}`;
    link.download = "";
    link.click();
  }

  const menu: ActionMenuItem[] = [
    { label: "Exportar a Excel", icon: FileDown, onSelect: downloadSheet },
    ...(active ? [{ label: "Registrar retiro", icon: DoorOpen, onSelect: () => setRetiring(true), destructive: true }] : []),
  ];

  return (
    <section className="space-y-5">
      <Link href="/recursos-humanos/empleados" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 gap-1" })}>
        <ArrowLeft aria-hidden />
        Empleados
      </Link>

      <header className="panel">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5">
          <span
            aria-hidden
            className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold tracking-tight text-primary-foreground sm:size-14 sm:text-lg"
          >
            <SantaHat className="absolute -top-3 -left-2 w-8 -rotate-[14deg]" />
            {initialsOf(e.fullName)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="text-xl font-semibold tracking-tight text-foreground uppercase sm:text-2xl">{e.fullName}</h1>
              <span className="flex flex-wrap items-center gap-1.5">
                <EmployeeStatusBadge status={e.status} />
                {alerts.map((a) => (
                  <AlertBadge key={a.kind} alert={a} />
                ))}
              </span>
            </div>
            <p className="page-desc">
              {e.position ? titleCase(e.position) : "Sin cargo"} · {company ?? "Sin empresa"}
            </p>
          </div>
          <div className="flex items-center gap-2 max-sm:w-full">
            <Button className="h-11 px-4 max-sm:flex-1 md:h-10" onClick={() => setEditing(true)}>
              <Pencil aria-hidden />
              Editar
            </Button>
            <ActionMenu label="Más acciones" items={menu} />
          </div>
        </div>
      </header>

      <TabBar
        label="Secciones del empleado"
        items={EMPLOYEE_TABS.map((key) => ({
          key,
          label: EMPLOYEE_TAB_LABELS[key],
          count: key === "incapacidades" ? novelties.incapacities.length : key === "permisos" ? novelties.leaves.length : key === "vacaciones" ? novelties.vacations.length : key === "licencias" ? novelties.licenses.length : key === "retiros" ? terminations.length : undefined,
        }))}
        active={tab}
        onSelect={selectTab}
        idPrefix="employee-tab"
        panelId="employee-panel"
      />

      <div role="tabpanel" id="employee-panel" aria-labelledby={`employee-tab-${tab}`} className="space-y-4">
        {tab === "datos" && (
          <div className="grid items-start gap-4 xl:grid-cols-3">
            <div className="space-y-4 xl:col-span-2">
              <Group title="Datos personales" columns="wide">
                <Datum label="Nombres" value={e.firstName} />
                <Datum label="Apellidos" value={e.lastName} />
                <Datum label="Sexo" value={e.gender && GENDER_LABELS[e.gender]} />
                <Datum label="Tipo de documento" value={ID_TYPE_LABELS[e.idType] ?? e.idType} />
                <Datum label="N° de documento" value={e.cedula} />
                <Datum label="Lugar de expedición" value={e.idIssuePlace} />
                <Datum label="N° de carpeta" value={e.folderNumber} />
                <Datum label="Celular" value={e.phone} />
                <Datum label="Teléfono" value={e.landline} />
                <Datum label="Correo" value={e.email} />
                <Datum label="Dirección de residencia" value={e.address} />
              </Group>

              <Group title="Información laboral" columns="wide">
                <Datum label="Empresa" value={company} />
                <Datum label="Cargo" value={e.position} />
                <Datum label="Lugar de trabajo" value={e.workLocation} />
                <Datum label="Municipio" value={e.municipality} />
                <Datum label="Horario" value={e.workSchedule} />
                <Datum label="Fecha de ingreso" value={date(e.hireDate)} />
                <Datum label="Inicio de contrato" value={date(e.contractStartDate)} />
                <Datum label="Tipo de contrato" value={CONTRACT_TYPE_LABELS[e.contractType] ?? e.contractType} />
                <Datum label="Fin de contrato" value={isFixedTerm(e) ? date(e.contractEndDate) : "Sin fecha límite"} />
                <Datum label="Estado del contrato" value={renewal ? contractRenewalLabel(renewal) : null} />
                <Datum label="Fecha de salida" value={date(e.exitDate)} />
                <Datum label="Nota de contrato" value={e.contractNote} wide />
              </Group>

              <Group title="Contactos de emergencia">
                <Contact title="Contacto 1" name={e.contact1Name} relationship={e.contact1Relationship} phone={e.contact1Phone} />
                <Contact title="Contacto 2" name={e.contact2Name} relationship={e.contact2Relationship} phone={e.contact2Phone} />
              </Group>
            </div>

            <div className="space-y-4">
              <Group title="Cuenta de nómina" columns="side">
                <Datum label="Banco" value={e.bankName} />
                <Datum label="Tipo de cuenta" value={e.bankAccountType ? (ACCOUNT_TYPE_LABELS[e.bankAccountType] ?? e.bankAccountType) : null} />
                <Datum label="Número de cuenta" value={e.bankAccountNumber} />
              </Group>

              <Group title="Seguridad social" columns="side">
                <Datum label="EPS" value={e.eps} />
                <Datum label="Fondo de pensiones" value={e.pensionFund} />
                <Datum label="Fondo de cesantías" value={e.severanceFund} />
                <Datum label="ARL" value={e.arl} />
                <Datum label="Caja de compensación" value={e.compensationFund} />
                <Datum label="Exámenes médicos" value={e.hasMedicalExam ? `Sí${e.medicalExamDate ? ` · ${formatDisplayDate(e.medicalExamDate)}` : ""}` : "No"} />
              </Group>

              <Group title="Observaciones">
                <Datum label="Notas" value={e.notes} wide />
              </Group>
            </div>
          </div>
        )}

        {(tab === "quincenas" || tab === "incapacidades" || tab === "permisos" || tab === "vacaciones" || tab === "licencias") && <EmployeeNovelties view={novelties} tab={tab} />}

        {tab === "retiros" && (
          <RecordList caption="Retiros del empleado" isEmpty={retirements.length === 0} empty="Sin retiros registrados.">
            {retirements.map((t) => (
              <RecordRow
                key={t.id}
                title={TERMINATION_LABELS[t.type] ?? t.type}
                status={<StatusPill tone={t.settlementPaid ? "ok" : "warn"}>{t.settlementPaid ? "Pagada" : "Pendiente"}</StatusPill>}
                dates={formatDisplayDate(t.exitDate)}
                detail={[t.reason, t.notes].filter(Boolean).join(" · ").replace(/\s+/g, " ") || null}
              />
            ))}
          </RecordList>
        )}
      </div>

      <SlideOver open={editing} onOpenChange={setEditing} wide title="Editar empleado" description={e.fullName}>
        <EmployeeForm
          employee={e}
          companies={companies}
          onCancel={() => setEditing(false)}
          onDone={(msg) => {
            flash(msg);
            setEditing(false);
          }}
        />
      </SlideOver>

      <SlideOver open={retiring} onOpenChange={setRetiring} title="Registrar retiro" description={e.fullName}>
        <TerminationForm
          employeeId={e.id}
          today={today}
          onCancel={() => setRetiring(false)}
          onDone={(msg) => {
            flash(msg);
            setRetiring(false);
          }}
        />
      </SlideOver>
    </section>
  );
}
