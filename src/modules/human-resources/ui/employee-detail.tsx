"use client";

import { ArrowLeft, DoorOpen, FileDown, Pencil } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { PageHeader } from "@/components/app/page-header";
import { SlideOver } from "@/components/app/slide-over";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { contractAlerts, contractRenewalLabel, contractRenewalStatus, isFixedTerm } from "../domain/contract";
import { ACCOUNT_TYPE_LABELS, CONTRACT_TYPE_LABELS, ID_TYPE_LABELS, TERMINATION_LABELS, type CompanyOption, type EmployeeRecord, type TerminationRecord } from "../domain/employee";
import { AlertBadge, EmployeeStatusBadge } from "./employee-badges";
import type { EmployeeNoveltiesView } from "../application/novelty-queries";
import { EmployeeForm } from "./employee-form";
import { EmployeeNovelties } from "./employee-novelties";
import { TerminationForm } from "./termination-form";

const EMPTY = "—";

function Datum({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="micro-label">{label}</dt>
      <dd className="mt-1.5 text-sm font-medium break-words">{value || EMPTY}</dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel">
      <h2 className="plate-head micro-label">{title}</h2>
      <dl className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>
    </section>
  );
}

const date = (iso: string | null) => (iso ? formatDisplayDate(iso) : null);

/**
 * The file of one employee, grouped as in the legacy app: personal data, contract, social security,
 * payroll account, emergency contacts and notes, with the retirements below.
 */
export function EmployeeDetail({
  employee: e,
  terminations,
  companies,
  today,
  novelties,
}: {
  employee: EmployeeRecord;
  terminations: readonly TerminationRecord[];
  companies: readonly CompanyOption[];
  today: string;
  novelties: EmployeeNoveltiesView;
}) {
  const [editing, setEditing] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const { message, flash } = useFlashMessage();
  const company = companies.find((c) => c.id === e.companyId)?.name ?? null;
  const renewal = contractRenewalStatus(e);
  const alerts = contractAlerts(e, today);
  const active = e.status === "activo";

  return (
    <section className="space-y-5">
      <Link href="/recursos-humanos/empleados" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 gap-1" })}>
        <ArrowLeft aria-hidden />
        Empleados
      </Link>

      <PageHeader
        title={e.fullName}
        description={`${e.position ?? "Sin cargo"} · ${company ?? "Sin empresa"}`}
        actions={
          <>
            <EmployeeStatusBadge status={e.status} />
            <a href={`/api/recursos-humanos/empleados/${e.id}/exportar?anio=${novelties.year}`} download className={buttonVariants({ variant: "outline", className: "h-11 gap-2 px-4 md:h-10" })}>
              <FileDown aria-hidden />
              Excel
            </a>
            {alerts.map((a) => (
              <AlertBadge key={a.kind} alert={a} />
            ))}
            {active && (
              <Button variant="destructive" className="h-11 px-4 md:h-10" onClick={() => setRetiring(true)}>
                <DoorOpen aria-hidden />
                Registrar retiro
              </Button>
            )}
            <Button className="h-11 px-4 md:h-10" onClick={() => setEditing(true)}>
              <Pencil aria-hidden />
              Editar
            </Button>
          </>
        }
      />

      <Group title="Datos personales">
        <Datum label="Tipo de documento" value={ID_TYPE_LABELS[e.idType] ?? e.idType} />
        <Datum label="N° de documento" value={e.cedula} />
        <Datum label="Lugar de expedición" value={e.idIssuePlace} />
        <Datum label="Nombres" value={e.firstName} />
        <Datum label="Apellidos" value={e.lastName} />
        <Datum label="N° de carpeta" value={e.folderNumber} />
        <Datum label="Correo" value={e.email} />
        <Datum label="Celular" value={e.phone} />
        <Datum label="Teléfono" value={e.landline} />
        <Datum label="Dirección de residencia" value={e.address} />
      </Group>

      <Group title="Información laboral">
        <Datum label="Empresa" value={company} />
        <Datum label="Cargo" value={e.position} />
        <Datum label="Lugar de trabajo" value={e.workLocation} />
        <Datum label="Municipio" value={e.municipality} />
        <Datum label="Horario" value={e.workSchedule} />
        <Datum label="Fecha de ingreso" value={date(e.hireDate)} />
        <Datum label="Tipo de contrato" value={CONTRACT_TYPE_LABELS[e.contractType] ?? e.contractType} />
        <Datum label="Fin de contrato" value={isFixedTerm(e) ? date(e.contractEndDate) : "Sin fecha límite"} />
        <Datum label="Estado del contrato" value={renewal ? contractRenewalLabel(renewal) : null} />
        <Datum label="Fecha de salida" value={date(e.exitDate)} />
        {e.contractNote && (
          <div className="min-w-0 sm:col-span-2 lg:col-span-3">
            <dt className="micro-label">Nota de contrato</dt>
            <dd className="mt-1.5 text-sm font-medium whitespace-pre-line">{e.contractNote}</dd>
          </div>
        )}
      </Group>

      <Group title="Seguridad social">
        <Datum label="EPS" value={e.eps} />
        <Datum label="Fondo de pensiones" value={e.pensionFund} />
        <Datum label="Fondo de cesantías" value={e.severanceFund} />
        <Datum label="ARL" value={e.arl} />
        <Datum label="Caja de compensación" value={e.compensationFund} />
        <Datum label="Exámenes médicos" value={e.hasMedicalExam ? `Sí${e.medicalExamDate ? ` · ${formatDisplayDate(e.medicalExamDate)}` : ""}` : "No"} />
      </Group>

      <Group title="Cuenta de nómina">
        <Datum label="Banco" value={e.bankName} />
        <Datum label="Tipo de cuenta" value={e.bankAccountType ? (ACCOUNT_TYPE_LABELS[e.bankAccountType] ?? e.bankAccountType) : null} />
        <Datum label="Número de cuenta" value={e.bankAccountNumber} />
      </Group>

      <Group title="Contactos de emergencia">
        <Datum label="Contacto 1" value={e.contact1Name} />
        <Datum label="Parentesco" value={e.contact1Relationship} />
        <Datum label="Teléfono" value={e.contact1Phone} />
        <Datum label="Contacto 2" value={e.contact2Name} />
        <Datum label="Parentesco" value={e.contact2Relationship} />
        <Datum label="Teléfono" value={e.contact2Phone} />
      </Group>

      {e.notes && (
        <section className="panel">
          <h2 className="plate-head micro-label">Observaciones</h2>
          <p className="p-4 text-sm whitespace-pre-line">{e.notes}</p>
        </section>
      )}

      <EmployeeNovelties view={novelties} />

      <section className="panel">
        <h2 className="plate-head micro-label">Retiros</h2>
        {terminations.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Sin retiros registrados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <caption className="sr-only">Retiros del empleado</caption>
              <thead>
                <tr className="border-b text-left">
                  {["Motivo", "Fecha", "Liquidación", "Detalle"].map((h) => (
                    <th key={h} scope="col" className="micro-label px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {terminations.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3">{TERMINATION_LABELS[t.type] ?? t.type}</td>
                    <td className="num px-4 py-3">{formatDisplayDate(t.exitDate)}</td>
                    <td className="px-4 py-3">{t.settlementPaid ? "Pagada" : "Pendiente"}</td>
                    <td className="px-4 py-3">{[t.reason, t.notes].filter(Boolean).join(" · ") || EMPTY}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <FlashMessage message={message} />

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
