"use client";

import { ActionForm, Field } from "@/components/app/action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { registerTerminationAction } from "../application/hr-actions";
import { TERMINATION_LABELS } from "../domain/employee";

/**
 * Registers the retirement of an employee: it also marks the employee as retired on that date.
 * With `employees` (and no `employeeId`) the form asks which of them leaves.
 */
export function TerminationForm({
  employeeId,
  employees,
  today,
  onDone,
  onCancel,
}: {
  employeeId?: string;
  employees?: ReadonlyArray<{ id: string; fullName: string; cedula: string }>;
  today: string;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  return (
    <ActionForm
      action={(fd) => registerTerminationAction(employeeId ?? String(fd.get("employeeId") ?? ""), fd)}
      submitLabel="Registrar retiro"
      destructive
      onDone={onDone}
      onCancel={onCancel}
    >
      <p className="text-sm text-muted-foreground">El empleado se marca como retirado y conserva todo su historial.</p>
      {!employeeId && (
        <Field label="Empleado" htmlFor="termination-employee" required>
          <NativeSelect id="termination-employee" name="employeeId" defaultValue="" required>
            <option value="" disabled>
              Elige un empleado
            </option>
            {(employees ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName} — {e.cedula}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <Field label="Motivo de salida" htmlFor="termination-type" required>
        <NativeSelect id="termination-type" name="type" defaultValue="renuncia">
          {Object.entries(TERMINATION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Fecha de salida" htmlFor="termination-date" required>
        <Input id="termination-date" name="exitDate" type="date" defaultValue={today} required className="h-10 md:h-9" />
      </Field>
      <Field label="Detalle" htmlFor="termination-reason">
        <Textarea id="termination-reason" name="reason" rows={2} maxLength={500} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="settlementPaid" className="size-4 accent-primary" />
        Liquidación pagada
      </label>
      <Field label="Observaciones" htmlFor="termination-notes">
        <Textarea id="termination-notes" name="notes" rows={2} maxLength={500} />
      </Field>
    </ActionForm>
  );
}
