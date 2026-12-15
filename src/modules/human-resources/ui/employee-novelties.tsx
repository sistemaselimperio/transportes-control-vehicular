"use client";

import { Plus, RefreshCw } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { SlideOver } from "@/components/app/slide-over";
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
import { sortNewestFirst, type EmployeeTab } from "../domain/employee-detail-tabs";
import { workingDaysInclusive } from "../domain/workdays";
import { HolidaySyncNotice } from "./holiday-sync-notice";
import { IncapacityForm, LeaveForm, LicenseForm, VacationForm } from "./novelty-forms";
import { NoveltyRowActions, type NoveltyContext } from "./novelty-row-actions";
import { NoveltyTable, RecordList, RecordRow, StatusPill, incapacityTone, licenseTone, vacationTone } from "./novelty-table";

/** The tabs of the employee file that show novelties. */
export type NoveltyTab = Extract<EmployeeTab, "quincenas" | "incapacidades" | "permisos" | "vacaciones" | "licencias">;
type Creating = "incapacity" | "leave" | "license" | "vacation" | null;

const CREATE_TITLES: Record<Exclude<Creating, null>, string> = {
  incapacity: "Registrar incapacidad",
  leave: "Registrar permiso",
  license: "Agregar licencia",
  vacation: "Agregar período de vacaciones",
};

const date = (iso: string) => formatDisplayDate(iso);
const range = (start: string, end: string) => `${date(start)} → ${date(end)}`;
/** Reason and notes as one line of text. */
const joined = (...parts: (string | null | undefined)[]) => parts.map((p) => p?.trim()).filter(Boolean).join(" · ") || null;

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
 * The novelties of one employee, one tab at a time (the tab is chosen by the employee file): quincenas,
 * incapacities, leaves, vacations and licenses, each as one-line rows (newest first) with create, edit
 * and delete. The calculations come from the server.
 */
export function EmployeeNovelties({ view, tab }: { view: EmployeeNoveltiesView; tab: NoveltyTab }) {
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

  const quincenas = useMemo(() => sortNewestFirst(view.quincenas, (q) => q.start), [view.quincenas]);
  const incapacities = useMemo(() => sortNewestFirst(view.incapacities, (r) => r.startDate), [view.incapacities]);
  const leaves = useMemo(() => sortNewestFirst(view.leaves, (r) => r.startDate), [view.leaves]);
  const vacationPeriods = useMemo(() => sortNewestFirst(view.vacations, (r) => r.startDate), [view.vacations]);
  const licenses = useMemo(() => sortNewestFirst(view.licenses, (r) => r.startDate), [view.licenses]);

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
    <div className="space-y-3">
      <HolidaySyncNotice years={view.missingHolidayYears} onDone={flash} />

      {tab === "quincenas" && (
        <>
          <form method="get" action={`/recursos-humanos/empleados/${employeeId}`} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value="quincenas" />
            <label className="space-y-1.5 text-sm">
              <span className="block">Año</span>
              <Input name="anio" type="number" min="2000" max="2099" defaultValue={view.year} className="h-11 w-28 md:h-10" />
            </label>
            <Button type="submit" variant="secondary" className="h-11 px-4 md:h-10">
              Ver
            </Button>
          </form>

          {quincenas.length === 0 ? (
            <div className="panel p-6 text-center text-sm text-muted-foreground">Sin quincenas para {view.year}.</div>
          ) : (
            <>
              <ul aria-label={`Quincenas de ${view.year}`} className="grid gap-2 md:hidden">
                {quincenas.map((q) => (
                  <li key={`${q.periodKey}-${q.baseDays}-${q.baseDaysOverridden}`} className="space-y-2 rounded-2xl border bg-card p-3 text-sm shadow-soft">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium uppercase">{q.label}</span>
                      <span className="num rounded-md border px-1.5 py-0.5 text-xs">{q.workedDays} d trabajados</span>
                    </div>
                    <p className="num text-xs text-muted-foreground">{range(q.start, q.end)}</p>
                    <dl className="grid grid-cols-4 gap-2 text-center text-xs">
                      {[
                        ["Perm.", q.leaveDays],
                        ["Incap.", q.incapacityDays],
                        ["Vac.", q.vacationDays],
                        ["Lic.", q.unpaidLicenseDays],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-md bg-muted px-1 py-1.5">
                          <dt className="text-muted-foreground">{label}</dt>
                          <dd className="num font-semibold">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      Días base
                      <InlineNumber
                        label={`Días base ${q.label}`}
                        initial={q.baseDaysOverridden ? String(q.baseDays) : ""}
                        placeholder={String(q.baseDays)}
                        onSave={(value) => setPayrollBaseAction(employeeId, q.periodKey, value)}
                        className="num h-10 w-24"
                      />
                    </label>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <NoveltyTable caption={`Quincenas de ${view.year}`} headers={["Quincena", "Rango", "Días base", "Permisos", "Incapacidad", "Vacaciones", "Licencia", "Trabajados"]} isEmpty={false} empty="" minWidth="48rem">
                  {quincenas.map((q) => (
                    <tr key={`${q.periodKey}-${q.baseDays}-${q.baseDaysOverridden}`}>
                      <td className="px-4 py-2 font-medium uppercase">{q.label}</td>
                      <td className="num px-4 py-2 text-xs text-muted-foreground">{range(q.start, q.end)}</td>
                      <td className="px-4 py-1.5">
                        <InlineNumber
                          label={`Días base ${q.label}`}
                          initial={q.baseDaysOverridden ? String(q.baseDays) : ""}
                          placeholder={String(q.baseDays)}
                          onSave={(value) => setPayrollBaseAction(employeeId, q.periodKey, value)}
                          className="num h-8 w-24"
                        />
                      </td>
                      <td className="num px-4 py-2">{q.leaveDays}</td>
                      <td className="num px-4 py-2">{q.incapacityDays}</td>
                      <td className="num px-4 py-2">{q.vacationDays}</td>
                      <td className="num px-4 py-2">{q.unpaidLicenseDays}</td>
                      <td className="num px-4 py-2 font-semibold">{q.workedDays}</td>
                    </tr>
                  ))}
                </NoveltyTable>
              </div>
            </>
          )}
        </>
      )}

      {tab === "incapacidades" && (
        <>
          {addButton("incapacity", "Registrar incapacidad")}
          <RecordList caption="Incapacidades" isEmpty={incapacities.length === 0} empty="Sin incapacidades registradas.">
            {incapacities.map((i) => {
              const status = incapacityStatus(i, today);
              const title = INCAPACITY_LABELS[i.type] ?? i.type;
              return (
                <RecordRow
                  key={i.id}
                  title={title}
                  status={<StatusPill tone={incapacityTone(status)}>{status}</StatusPill>}
                  dates={range(i.startDate, i.endDate)}
                  days={workingDaysInclusive(i.startDate, i.endDate, holidays)}
                  detail={joined(i.notes)}
                  extra={
                    i.certificatePath ? (
                      <a href={`/api/recursos-humanos/incapacidades/${i.id}/certificado`} target="_blank" rel="noreferrer" className="text-xs underline underline-offset-4">
                        Certificado
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">Sin adjunto</span>
                    )
                  }
                  actions={<NoveltyRowActions target={{ kind: "incapacity", record: i }} summary={`${title} · ${range(i.startDate, i.endDate)}`} context={context} onDone={flash} />}
                />
              );
            })}
          </RecordList>
        </>
      )}

      {tab === "permisos" && (
        <>
          {addButton("leave", "Registrar permiso")}
          <RecordList caption="Permisos" isEmpty={leaves.length === 0} empty="Sin permisos registrados.">
            {leaves.map((l) => {
              const title = LEAVE_LABELS[l.type] ?? l.type;
              return (
                <RecordRow
                  key={l.id}
                  title={title}
                  dates={range(l.startDate, l.endDate)}
                  days={l.days}
                  detail={joined(l.reason, l.notes)}
                  actions={<NoveltyRowActions target={{ kind: "leave", record: l }} summary={`${title} · ${date(l.startDate)} · ${l.days} días`} context={context} onDone={flash} />}
                />
              );
            })}
          </RecordList>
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

          <RecordList caption="Períodos de vacaciones" isEmpty={vacationPeriods.length === 0} empty="Sin períodos de vacaciones registrados.">
            {vacationPeriods.map((v) => {
              const status = vacationStatus(v, today);
              return (
                <RecordRow
                  key={v.id}
                  title={`Vacaciones ${v.year}`}
                  status={<StatusPill tone={vacationTone(status)}>{status}</StatusPill>}
                  dates={range(v.startDate, v.endDate)}
                  days={v.days}
                  detail={joined(v.destination, v.notes)}
                  actions={<NoveltyRowActions target={{ kind: "vacation", record: v }} summary={`Vacaciones ${range(v.startDate, v.endDate)}`} context={context} onDone={flash} />}
                />
              );
            })}
          </RecordList>
        </div>
      )}

      {tab === "licencias" && (
        <>
          {addButton("license", "Agregar licencia")}
          <RecordList caption="Licencias" isEmpty={licenses.length === 0} empty="Sin licencias registradas.">
            {licenses.map((l) => {
              const status = licenseStatus(l, today);
              const title = LICENSE_LABELS[l.type] ?? l.type;
              return (
                <RecordRow
                  key={l.id}
                  title={title}
                  status={<StatusPill tone={licenseTone(status)}>{status}</StatusPill>}
                  dates={range(l.startDate, l.endDate)}
                  days={l.days}
                  detail={joined(l.reason, l.notes)}
                  actions={<NoveltyRowActions target={{ kind: "license", record: l }} summary={`${title} · ${range(l.startDate, l.endDate)}`} context={context} onDone={flash} />}
                />
              );
            })}
          </RecordList>
        </>
      )}

      <FlashMessage message={message} />

      <SlideOver open={creating !== null} onOpenChange={(open) => !open && setCreating(null)} title={creating ? CREATE_TITLES[creating] : ""}>
        {creating === "incapacity" && <IncapacityForm employeeId={employeeId} holidayDates={view.holidayDates} onDone={done} onCancel={() => setCreating(null)} />}
        {creating === "leave" && <LeaveForm employeeId={employeeId} holidayDates={view.holidayDates} vacationBalance={view.leaveVacationBalance} onDone={done} onCancel={() => setCreating(null)} />}
        {creating === "license" && <LicenseForm employeeId={employeeId} holidayDates={view.holidayDates} onDone={done} onCancel={() => setCreating(null)} />}
        {creating === "vacation" && <VacationForm employeeId={employeeId} holidayDates={view.holidayDates} available={vacations.available} onDone={done} onCancel={() => setCreating(null)} />}
      </SlideOver>
    </div>
  );
}
