"use client";

import { Plus, RefreshCw } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { SlideOver } from "@/components/app/slide-over";
import { TabBar } from "@/components/app/tab-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { recalcEntitlementAction, setEntitlementAction, setPayrollBaseAction } from "../application/novelty-actions";
import type { EmployeeNoveltiesView } from "../application/novelty-queries";
import {
  INCAPACITY_LABELS,
  LEAVE_LABELS,
  LICENSE_LABELS,
  incapacityStatus,
  licenseStatus,
  vacationStatus,
} from "../domain/novelty";
import { workingDaysInclusive } from "../domain/workdays";
import { HolidaySyncNotice } from "./holiday-sync-notice";
import { IncapacityForm, LeaveForm, LicenseForm, VacationForm } from "./novelty-forms";
import { NoveltyRowActions, type NoveltyContext } from "./novelty-row-actions";
import { NoveltyTable, StatusPill, incapacityTone, licenseTone, vacationTone } from "./novelty-table";

type TabKey = "quincenas" | "incapacidades" | "permisos" | "vacaciones" | "licencias";
type Creating = "incapacity" | "leave" | "license" | "vacation" | null;

const CREATE_TITLES: Record<Exclude<Creating, null>, string> = {
  incapacity: "Registrar incapacidad",
  leave: "Registrar permiso",
  license: "Agregar licencia",
  vacation: "Agregar período de vacaciones",
};

const date = (iso: string) => formatDisplayDate(iso);

/** A number input that saves on blur through a server action, only when its value changed. */
function InlineNumber({ label, initial, placeholder, onSave, className }: { label: string; initial: string; placeholder?: string; onSave: (value: string) => Promise<{ ok: boolean; message?: string; error?: string }>; className?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-1">
      <Input
        type="number"
        step="0.5"
        min="0"
        inputMode="decimal"
        aria-label={label}
        defaultValue={initial}
        placeholder={placeholder}
        disabled={pending}
        className={className}
        onBlur={(e) => {
          const value = e.currentTarget.value.trim();
          if (value === initial) return;
          setError(null);
          startTransition(async () => {
            const result = await onSave(value);
            if (!result.ok) setError(result.error ?? "No se pudo guardar.");
          });
        }}
      />
      {error && (
        <p role="alert" className="max-w-48 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The novelties of one employee, as in the legacy file: quincenas, incapacities, leaves, vacations
 * and licenses, each with create, edit and delete. The calculations come from the server.
 */
export function EmployeeNovelties({ view }: { view: EmployeeNoveltiesView }) {
  const [tab, setTab] = useState<TabKey>("quincenas");
  const [creating, setCreating] = useState<Creating>(null);
  const [recalcError, setRecalcError] = useState<string | null>(null);
  const [recalculating, startRecalc] = useTransition();
  const { message, flash } = useFlashMessage();
  const { employeeId, today, vacationSummary: vacations } = view;

  const context: NoveltyContext = { holidayDates: view.holidayDates, leaveBalance: view.leaveVacationBalance, vacationAvailable: vacations.available };
  const done = (msg: string) => {
    setCreating(null);
    flash(msg);
  };
  const currentYear = Number(today.slice(0, 4));
  const holidays = useMemo(() => new Set(view.holidayDates), [view.holidayDates]);

  function recalc() {
    setRecalcError(null);
    startRecalc(async () => {
      const result = await recalcEntitlementAction(employeeId);
      if (result.ok) flash(result.message);
      else setRecalcError(result.error);
    });
  }

  const addButton = (kind: Exclude<Creating, null>, label: string) => (
    <Button type="button" className="h-11 px-4 md:h-10" onClick={() => setCreating(kind)}>
      <Plus aria-hidden />
      {label}
    </Button>
  );

  return (
    <section className="space-y-4" aria-labelledby="novelties-title">
      <h2 id="novelties-title" className="text-lg font-semibold">
        Novedades
      </h2>

      <HolidaySyncNotice years={view.missingHolidayYears} onDone={flash} />

      <TabBar
        label="Novedades del empleado"
        items={[
          { key: "quincenas" as const, label: "Quincenas" },
          { key: "incapacidades" as const, label: "Incapacidades", count: view.incapacities.length },
          { key: "permisos" as const, label: "Permisos", count: view.leaves.length },
          { key: "vacaciones" as const, label: "Vacaciones", count: view.vacations.length },
          { key: "licencias" as const, label: "Licencias", count: view.licenses.length },
        ]}
        active={tab}
        onSelect={setTab}
        idPrefix="novelty-tab"
        panelId="novelty-panel"
      />

      <div role="tabpanel" id="novelty-panel" aria-labelledby={`novelty-tab-${tab}`} className="space-y-3">
        {tab === "quincenas" && (
          <>
            <form method="get" action={`/recursos-humanos/empleados/${employeeId}`} className="flex flex-wrap items-end gap-2">
              <label className="space-y-1.5 text-sm">
                <span className="block">Año</span>
                <Input name="anio" type="number" min="2000" max="2099" defaultValue={view.year} className="h-11 w-28 md:h-10" />
              </label>
              <Button type="submit" variant="secondary" className="h-11 px-4 md:h-10">
                Ver
              </Button>
            </form>
            <NoveltyTable
              caption={`Quincenas de ${view.year}`}
              headers={["Quincena", "Rango", "Días base", "Permisos", "Incapacidad", "Vacaciones", "Licencia", "Trabajados"]}
              isEmpty={view.quincenas.length === 0}
              empty={`Sin quincenas para ${view.year}.`}
              minWidth="48rem"
            >
              {view.quincenas.map((q) => (
                <tr key={`${q.periodKey}-${q.baseDays}-${q.baseDaysOverridden}`}>
                  <td className="px-4 py-3 font-medium">{q.label}</td>
                  <td className="num px-4 py-3 text-xs text-muted-foreground">
                    {date(q.start)} → {date(q.end)}
                  </td>
                  <td className="px-4 py-2">
                    <InlineNumber
                      label={`Días base ${q.label}`}
                      initial={q.baseDaysOverridden ? String(q.baseDays) : ""}
                      placeholder={String(q.baseDays)}
                      onSave={(value) => setPayrollBaseAction(employeeId, q.periodKey, value)}
                      className="num h-10 w-24 md:h-8"
                    />
                  </td>
                  <td className="num px-4 py-3">{q.leaveDays}</td>
                  <td className="num px-4 py-3">{q.incapacityDays}</td>
                  <td className="num px-4 py-3">{q.vacationDays}</td>
                  <td className="num px-4 py-3">{q.unpaidLicenseDays}</td>
                  <td className="num px-4 py-3 font-semibold">{q.workedDays}</td>
                </tr>
              ))}
            </NoveltyTable>
          </>
        )}

        {tab === "incapacidades" && (
          <>
            {addButton("incapacity", "Registrar incapacidad")}
            <NoveltyTable caption="Incapacidades" headers={["Tipo", "Desde", "Hasta", "Días", "Estado", "Certificado", "Acciones"]} isEmpty={view.incapacities.length === 0} empty="Sin incapacidades registradas.">
              {view.incapacities.map((i) => {
                const status = incapacityStatus(i, today);
                const summary = `${INCAPACITY_LABELS[i.type] ?? i.type} · ${date(i.startDate)} → ${date(i.endDate)}`;
                return (
                  <tr key={i.id}>
                    <td className="px-4 py-3">{INCAPACITY_LABELS[i.type] ?? i.type}</td>
                    <td className="num px-4 py-3">{date(i.startDate)}</td>
                    <td className="num px-4 py-3">{date(i.endDate)}</td>
                    <td className="num px-4 py-3">{workingDaysInclusive(i.startDate, i.endDate, holidays)}</td>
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
                      <NoveltyRowActions target={{ kind: "incapacity", record: i }} summary={summary} context={context} onDone={flash} />
                    </td>
                  </tr>
                );
              })}
            </NoveltyTable>
          </>
        )}

        {tab === "permisos" && (
          <>
            {addButton("leave", "Registrar permiso")}
            <NoveltyTable caption="Permisos" headers={["Tipo", "Desde", "Hasta", "Días", "Motivo", "Acciones"]} isEmpty={view.leaves.length === 0} empty="Sin permisos registrados.">
              {view.leaves.map((l) => (
                <tr key={l.id}>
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
          </>
        )}

        {tab === "vacaciones" && (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {vacations.rows.map((r) => (
                <div key={r.year} className="panel p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-semibold">Año {r.year}</p>
                    {r.isCurrent && <StatusPill tone="info">Año actual · automático</StatusPill>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{r.from && r.to ? `${date(r.from)} — ${date(r.to)}` : "Sin contrato vigente"}</p>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Derecho</dt>
                      <dd className="num font-semibold">
                        {r.isCurrent ? (
                          `${r.entitled} días`
                        ) : (
                          <InlineNumber label={`Derecho ${r.year}`} initial={String(r.entitled)} onSave={(value) => setEntitlementAction(employeeId, r.year, value)} className="num h-10 w-24 text-right md:h-8" />
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Tomados</dt>
                      <dd className="num font-semibold">{r.used} días</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t pt-2">
                      <dt className="text-muted-foreground">Disponibles</dt>
                      <dd className={`num font-semibold ${r.availableYear < 0 ? "text-destructive" : "text-ok-foreground"}`}>{r.availableYear} días</dd>
                    </div>
                  </dl>
                  {!r.isCurrent && <p className="mt-2 text-xs text-muted-foreground">Derecho editable: escribe el número y sal del campo para guardar.</p>}
                </div>
              ))}
            </div>

            <div className="panel p-4">
              <p className="micro-label">Total disponible</p>
              <p className="num mt-1 text-3xl font-semibold">{vacations.available < 0 ? `Debe ${Math.abs(vacations.available)} días` : `${vacations.available} días`}</p>
              <p className="mt-1 text-xs text-muted-foreground">{vacations.rows.map((r) => `${r.year}: ${r.availableYear}`).join(" + ") || "Sin años registrados"}</p>
            </div>

            {vacations.owed > 0 && <p className="rounded-xl border border-warn/60 bg-warn/30 p-3 text-sm">Nota: hay {vacations.owed} días tomados por encima del derecho causado.</p>}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl text-xs text-muted-foreground">
                Fórmula: (días laborales × 15) ÷ 360, año por año, redondeando al alza. Se excluyen domingos, festivos colombianos y los permisos con descuento de vacaciones (máximo 7 días por año).
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="h-11 px-4 md:h-10" disabled={recalculating} onClick={recalc}>
                  <RefreshCw className={recalculating ? "animate-spin" : ""} aria-hidden />
                  {recalculating ? "Calculando…" : `Recalcular derecho ${currentYear}`}
                </Button>
                {addButton("vacation", "Agregar período de vacaciones")}
              </div>
            </div>
            {recalcError && (
              <p role="alert" className="text-sm text-destructive">
                {recalcError}
              </p>
            )}

            <NoveltyTable caption="Períodos de vacaciones" headers={["Año", "Desde", "Hasta", "Días", "Destino", "Observaciones", "Estado", "Acciones"]} isEmpty={view.vacations.length === 0} empty="Sin períodos de vacaciones registrados." minWidth="52rem">
              {view.vacations.map((v) => {
                const status = vacationStatus(v, today);
                return (
                  <tr key={v.id}>
                    <td className="num px-4 py-3 font-medium">{v.year}</td>
                    <td className="num px-4 py-3">{date(v.startDate)}</td>
                    <td className="num px-4 py-3">{date(v.endDate)}</td>
                    <td className="num px-4 py-3">{v.days}</td>
                    <td className="px-4 py-3">{v.destination ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{v.notes ?? "—"}</td>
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
          </div>
        )}

        {tab === "licencias" && (
          <>
            {addButton("license", "Agregar licencia")}
            <NoveltyTable caption="Licencias" headers={["Tipo", "Desde", "Hasta", "Días", "Motivo", "Observaciones", "Estado", "Acciones"]} isEmpty={view.licenses.length === 0} empty="Sin licencias registradas." minWidth="52rem">
              {view.licenses.map((l) => {
                const status = licenseStatus(l, today);
                return (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-medium">{LICENSE_LABELS[l.type] ?? l.type}</td>
                    <td className="num px-4 py-3">{date(l.startDate)}</td>
                    <td className="num px-4 py-3">{date(l.endDate)}</td>
                    <td className="num px-4 py-3">{l.days}</td>
                    <td className="px-4 py-3">{l.reason}</td>
                    <td className="px-4 py-3 text-muted-foreground">{l.notes ?? "—"}</td>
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
          </>
        )}
      </div>

      <FlashMessage message={message} />

      <SlideOver open={creating !== null} onOpenChange={(open) => !open && setCreating(null)} title={creating ? CREATE_TITLES[creating] : ""}>
        {creating === "incapacity" && <IncapacityForm employeeId={employeeId} holidayDates={view.holidayDates} onDone={done} onCancel={() => setCreating(null)} />}
        {creating === "leave" && <LeaveForm employeeId={employeeId} holidayDates={view.holidayDates} vacationBalance={view.leaveVacationBalance} onDone={done} onCancel={() => setCreating(null)} />}
        {creating === "license" && <LicenseForm employeeId={employeeId} holidayDates={view.holidayDates} onDone={done} onCancel={() => setCreating(null)} />}
        {creating === "vacation" && <VacationForm employeeId={employeeId} holidayDates={view.holidayDates} available={vacations.available} onDone={done} onCancel={() => setCreating(null)} />}
      </SlideOver>
    </section>
  );
}
