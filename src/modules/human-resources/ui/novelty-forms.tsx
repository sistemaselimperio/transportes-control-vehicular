"use client";

import { AlertTriangle, Paperclip } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { ActionForm, Field } from "@/components/app/action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  createIncapacityAction,
  createLeaveAction,
  createLicenseAction,
  createVacationAction,
  updateIncapacityAction,
  updateLeaveAction,
  updateLicenseAction,
  updateVacationAction,
} from "../application/novelty-actions";
import {
  INCAPACITY_LABELS,
  LEAVE_LABELS,
  LICENSE_DEFAULT_DAYS,
  LICENSE_LABELS,
  PAID_LICENSE_TYPES,
  type IncapacityRecord,
  type LeaveRecord,
  type LicenseRecord,
  type VacationRecord,
} from "../domain/novelty";
import { validateVacationLeave } from "../domain/vacation";
import { workingDaysInclusive } from "../domain/workdays";

/** The employee a form is for: fixed (hidden field) when opened from the employee file, a picker otherwise. */
export interface EmployeeChoice {
  id: string;
  fullName: string;
  cedula: string;
}

interface BaseProps {
  /** Set when the form belongs to one employee. */
  employeeId?: string;
  /** The picker options, when no `employeeId` is fixed. */
  employees?: readonly EmployeeChoice[];
  /** Holiday dates, to show the working days of the range as it is typed. */
  holidayDates: readonly string[];
  onDone: (message: string) => void;
  onCancel: () => void;
}

function EmployeeField({ employeeId, employees = [] }: Pick<BaseProps, "employeeId" | "employees">) {
  const id = useId();
  if (employeeId) return <input type="hidden" name="employeeId" value={employeeId} />;
  return (
    <Field label="Empleado" htmlFor={id} required>
      <NativeSelect id={id} name="employeeId" defaultValue="" required>
        <option value="" disabled>
          Elige un empleado
        </option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>
            {e.fullName} — {e.cedula}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** The two dates of a range and the working days between them (Monday to Saturday, no holidays). */
function useRange(initialStart: string, initialEnd: string, holidayDates: readonly string[]) {
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);
  const holidays = useMemo(() => new Set(holidayDates), [holidayDates]);
  const days = start && end && end >= start ? workingDaysInclusive(start, end, holidays) : 0;
  return { start, setStart, end, setEnd, days };
}

function RangeFields({ range, startLabel = "Desde", endLabel = "Hasta" }: { range: ReturnType<typeof useRange>; startLabel?: string; endLabel?: string }) {
  const startId = useId();
  const endId = useId();
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label={startLabel} htmlFor={startId} required>
        <Input id={startId} name="startDate" type="date" required value={range.start} onChange={(e) => range.setStart(e.target.value)} className="h-10 md:h-9" />
      </Field>
      <Field label={endLabel} htmlFor={endId} required>
        <Input id={endId} name="endDate" type="date" required value={range.end} min={range.start || undefined} onChange={(e) => range.setEnd(e.target.value)} className="h-10 md:h-9" />
      </Field>
    </div>
  );
}

function Duration({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-muted px-3 py-2 text-sm">{children}</p>;
}

function Alert({ level, children }: { level: "error" | "warning"; children: React.ReactNode }) {
  return (
    <div role={level === "error" ? "alert" : "status"} className={level === "error" ? "flex items-start gap-2 rounded-lg bg-destructive-soft p-2.5 text-sm text-destructive" : "flex items-start gap-2 rounded-lg bg-warn/60 p-2.5 text-sm text-warn-foreground"}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

/* ------------------------------ incapacities ------------------------------ */

export function IncapacityForm({ record, ...base }: BaseProps & { record?: IncapacityRecord }) {
  const range = useRange(record?.startDate ?? "", record?.endDate ?? "", base.holidayDates);
  const ids = { type: useId(), file: useId(), notes: useId() };
  return (
    <ActionForm
      action={(fd) => (record ? updateIncapacityAction(record.id, fd) : createIncapacityAction(fd))}
      submitLabel={record ? "Guardar cambios" : "Guardar"}
      onDone={base.onDone}
      onCancel={base.onCancel}
    >
      <p className="text-sm text-muted-foreground">Los días se descuentan automáticamente de la quincena correspondiente.</p>
      <EmployeeField employeeId={record?.employeeId ?? base.employeeId} employees={base.employees} />
      <Field label="Tipo" htmlFor={ids.type}>
        <NativeSelect id={ids.type} name="type" defaultValue={record?.type ?? "general"}>
          {Object.entries(INCAPACITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <RangeFields range={range} />
      <Duration>
        Duración calculada: <strong className="num">{range.days}</strong> días
      </Duration>
      <Field label="Certificado (PDF o imagen, hasta 4 MB)" htmlFor={ids.file}>
        {record?.certificatePath && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <a href={`/api/recursos-humanos/incapacidades/${record.id}/certificado`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">
              <Paperclip className="size-3.5" aria-hidden />
              Ver certificado actual
            </a>
            <label className="flex items-center gap-2 text-muted-foreground">
              <input type="checkbox" name="removeCertificate" className="size-4 accent-primary" />
              Eliminarlo al guardar
            </label>
          </div>
        )}
        <Input id={ids.file} name="certificate" type="file" accept="application/pdf,image/*" className="h-10 md:h-9" />
      </Field>
      <Field label="Observaciones" htmlFor={ids.notes}>
        <Textarea id={ids.notes} name="notes" rows={2} defaultValue={record?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}

/* --------------------------------- leaves --------------------------------- */

export function LeaveForm({ record, vacationBalance, ...base }: BaseProps & { record?: LeaveRecord; vacationBalance?: number }) {
  const range = useRange(record?.startDate ?? "", record?.endDate ?? "", base.holidayDates);
  const [type, setType] = useState(record?.type ?? "sin_pago");
  const [days, setDays] = useState(record ? String(record.days) : "");
  const ids = { type: useId(), days: useId(), reason: useId(), notes: useId() };

  const requested = days.trim() ? Number(days.replace(",", ".")) : range.days;
  const discounts = type === "vacaciones" && vacationBalance !== undefined;
  const check = discounts && Number.isFinite(requested) ? validateVacationLeave(requested, vacationBalance) : null;

  return (
    <ActionForm
      action={(fd) => (record ? updateLeaveAction(record.id, fd) : createLeaveAction(fd))}
      submitLabel={record ? "Guardar cambios" : "Guardar"}
      onDone={base.onDone}
      onCancel={base.onCancel}
    >
      <p className="text-sm text-muted-foreground">Los permisos sin pago y los descuentos de vacaciones restan días de la quincena.</p>
      <EmployeeField employeeId={record?.employeeId ?? base.employeeId} employees={base.employees} />
      <Field label="Tipo de permiso" htmlFor={ids.type}>
        <NativeSelect id={ids.type} name="type" value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(LEAVE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <RangeFields range={range} />
      <Field label="Días a descontar" htmlFor={ids.days} hint={`Vacío = ${range.days} días (rango completo). Usa 0.5 para medio día.`}>
        <Input id={ids.days} name="days" type="number" min="0.5" step="0.5" inputMode="decimal" placeholder={String(range.days)} value={days} onChange={(e) => setDays(e.target.value)} className="h-10 md:h-9" />
      </Field>
      {discounts && (
        <Duration>
          Disponibles: <strong className="num">{vacationBalance}</strong> días · a descontar <strong className="num">{Number.isFinite(requested) ? requested : 0}</strong>
        </Duration>
      )}
      {check?.message && <Alert level={check.level === "error" ? "error" : "warning"}>{check.message}</Alert>}
      <Field label="Motivo" htmlFor={ids.reason} required>
        <Input id={ids.reason} name="reason" required defaultValue={record?.reason ?? ""} className="h-10 md:h-9" />
      </Field>
      <Field label="Observaciones" htmlFor={ids.notes}>
        <Textarea id={ids.notes} name="notes" rows={2} defaultValue={record?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}

/* -------------------------------- licenses -------------------------------- */

export function LicenseForm({ record, ...base }: BaseProps & { record?: LicenseRecord }) {
  const range = useRange(record?.startDate ?? "", record?.endDate ?? "", base.holidayDates);
  const [type, setType] = useState(record?.type ?? "maternidad");
  const ids = { type: useId(), reason: useId(), notes: useId() };
  const legalDays = LICENSE_DEFAULT_DAYS[type] ?? null;
  const paid = PAID_LICENSE_TYPES.includes(type);

  return (
    <ActionForm
      action={(fd) => (record ? updateLicenseAction(record.id, fd) : createLicenseAction(fd))}
      submitLabel={record ? "Guardar cambios" : "Guardar licencia"}
      onDone={base.onDone}
      onCancel={base.onCancel}
    >
      <p className="text-sm text-muted-foreground">Las licencias remuneradas no descuentan días de la quincena; la licencia no remunerada sí.</p>
      <EmployeeField employeeId={record?.employeeId ?? base.employeeId} employees={base.employees} />
      <Field
        label="Tipo de licencia"
        htmlFor={ids.type}
        required
        hint={`${paid ? "Remunerada — no descuenta días" : "Sin remuneración — descuenta días"}${legalDays ? ` · Duración legal sugerida: ${legalDays} días` : ""}`}
      >
        <NativeSelect id={ids.type} name="type" value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(LICENSE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <RangeFields range={range} startLabel="Fecha de inicio" endLabel="Fecha de fin" />
      <Duration>
        Duración calculada: <strong className="num">{range.days}</strong> días
      </Duration>
      <Field label="Motivo" htmlFor={ids.reason} required>
        <Textarea id={ids.reason} name="reason" rows={2} required placeholder="Ej: Nacimiento de hijo" defaultValue={record?.reason ?? ""} />
      </Field>
      <Field label="Observaciones (opcional)" htmlFor={ids.notes}>
        <Textarea id={ids.notes} name="notes" rows={2} placeholder="Parentesco, tipo de calamidad o aprobación" defaultValue={record?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}

/* -------------------------------- vacations ------------------------------- */

export function VacationForm({ record, available, ...base }: BaseProps & { record?: VacationRecord; available?: number }) {
  const range = useRange(record?.startDate ?? "", record?.endDate ?? "", base.holidayDates);
  const ids = { destination: useId(), notes: useId() };
  const year = range.start ? Number(range.start.slice(0, 4)) : null;
  // The period being edited does not count against itself.
  const balance = available === undefined ? undefined : available + (record?.days ?? 0);
  const insufficient = balance !== undefined && range.days > 0 && range.days > balance;

  return (
    <ActionForm
      action={(fd) => (record ? updateVacationAction(record.id, fd) : createVacationAction(fd))}
      submitLabel={record ? "Guardar cambios" : "Guardar vacaciones"}
      onDone={base.onDone}
      onCancel={base.onCancel}
    >
      <p className="text-sm text-muted-foreground">Las vacaciones descuentan días de la quincena y del saldo disponible.</p>
      <EmployeeField employeeId={record?.employeeId ?? base.employeeId} employees={base.employees} />
      <RangeFields range={range} startLabel="Fecha de inicio" endLabel="Fecha de fin" />
      <Duration>
        Año: <strong className="num">{year ?? "—"}</strong> · Duración calculada: <strong className="num">{range.days}</strong> días
        {balance !== undefined && (
          <>
            {" "}
            · Disponibles: <strong className="num">{balance}</strong>
          </>
        )}
      </Duration>
      {insufficient && <Alert level="warning">Intentas registrar {range.days} días pero solo hay {balance} disponibles. Podrás continuar marcando la casilla de abajo, pero el exceso debe pagarse.</Alert>}
      {(insufficient || balance === undefined) && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="confirmExcess" className="mt-0.5 size-4 accent-primary" />
          <span>Registrar de todos modos si el saldo no alcanza (el exceso debería pagarse)</span>
        </label>
      )}
      <Field label="Motivo / Destino (opcional)" htmlFor={ids.destination}>
        <Input id={ids.destination} name="destination" placeholder="Ej: Cartagena, viaje familiar" defaultValue={record?.destination ?? ""} className="h-10 md:h-9" />
      </Field>
      <Field label="Observaciones (opcional)" htmlFor={ids.notes}>
        <Textarea id={ids.notes} name="notes" rows={2} defaultValue={record?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
