"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ActionForm, Field } from "@/components/app/action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { createEmployeeAction, updateEmployeeAction } from "../application/hr-actions";
import { parseFormDraft, serializeFormDraft, type FormDraftValues } from "../domain/form-draft";
import { ACCOUNT_TYPE_LABELS, CONTRACT_TYPE_LABELS, GENDER_LABELS, ID_TYPE_LABELS, STATUS_LABELS, type CompanyOption, type EmployeeRecord } from "../domain/employee";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 border-t pt-4 first:border-t-0 first:pt-0">
      <legend className="micro-label mb-3">{title}</legend>
      {children}
    </fieldset>
  );
}

/** A text input of the form; `name` is also its id. */
function TextInput({
  name,
  label,
  defaultValue,
  required,
  hint,
  placeholder,
  inputMode,
  maxLength,
}: {
  name: string;
  label: string;
  defaultValue?: string | null;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  inputMode?: "numeric" | "tel" | "email";
  maxLength?: number;
}) {
  return (
    <Field label={label} htmlFor={name} required={required} hint={hint}>
      <Input id={name} name={name} defaultValue={defaultValue ?? ""} placeholder={placeholder} inputMode={inputMode} maxLength={maxLength} className="h-10 md:h-9" />
    </Field>
  );
}

function Pair({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

/* A new employee's typed data is kept in the browser until it is created, so a reload or a redeploy
   (which leaves an open page calling server actions that no longer exist) does not lose it. */
const DRAFT_KEY = "hr:employee-draft:v1";

function readDraft(): FormDraftValues | null {
  try {
    return parseFormDraft(window.localStorage.getItem(DRAFT_KEY), new Date());
  } catch {
    return null;
  }
}

function writeDraft(form: HTMLFormElement | null) {
  try {
    const values: FormDraftValues = {};
    if (form) for (const [k, v] of new FormData(form)) if (typeof v === "string") values[k] = v;
    const raw = form ? serializeFormDraft(values, new Date()) : null;
    if (raw === null) window.localStorage.removeItem(DRAFT_KEY);
    else window.localStorage.setItem(DRAFT_KEY, raw);
  } catch {
    /* Storage may be unavailable (private mode, full quota): the draft is a convenience. */
  }
}

/**
 * Creates or edits an employee. Sensitive data (bank account, contacts) is only filled in here and
 * on the detail page; the server validates everything again.
 */
export function EmployeeForm(props: EmployeeFormProps) {
  /* Only a new employee keeps a draft; the form mounts on the client when its panel opens. */
  const [draft, setDraft] = useState(() => (props.employee || typeof window === "undefined" ? null : readDraft()));
  const discard = () => {
    writeDraft(null);
    setDraft(null);
  };
  /* Discarding remounts the fields with their blank defaults. */
  return <EmployeeFields key={draft ? "draft" : "blank"} {...props} draft={draft} onDiscard={discard} />;
}

interface EmployeeFormProps {
  /** The employee to edit; absent to create one. */
  employee?: EmployeeRecord;
  companies: readonly CompanyOption[];
  onDone: (message: string) => void;
  onCancel: () => void;
}

function EmployeeFields({
  employee,
  companies,
  onDone,
  onCancel,
  draft,
  onDiscard,
}: EmployeeFormProps & { draft: FormDraftValues | null; onDiscard: () => void }) {
  /** The draft's value of a field, else the employee's. */
  const pick = (name: string, value: string | null | undefined) => draft?.[name] ?? value;
  const [contractType, setContractType] = useState(pick("contractType", employee?.contractType) ?? "fijo");
  const [hasExam, setHasExam] = useState(draft?.hasMedicalExam ? draft.hasMedicalExam === "si" : (employee?.hasMedicalExam ?? false));
  const action = employee ? (fd: FormData) => updateEmployeeAction(employee.id, fd) : createEmployeeAction;
  const keepsDraft = !employee;

  return (
    <ActionForm
      action={action}
      submitLabel={employee ? "Guardar cambios" : "Crear empleado"}
      onDone={(message) => {
        if (keepsDraft) writeDraft(null);
        onDone(message);
      }}
      onCancel={() => {
        if (keepsDraft) writeDraft(null);
        onCancel();
      }}
      onFormChange={keepsDraft ? writeDraft : undefined}
    >
      {draft && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
          <span>Se recuperaron los datos que no alcanzaron a guardarse.</span>
          <Button type="button" variant="ghost" size="sm" onClick={onDiscard}>
            Borrar
          </Button>
        </div>
      )}
      <Section title="Datos personales">
        <Pair>
          <Field label="Tipo de documento" htmlFor="idType" required>
            <NativeSelect id="idType" name="idType" defaultValue={pick("idType", employee?.idType) ?? "cc"}>
              {Object.entries(ID_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <TextInput name="cedula" label="N° de documento" defaultValue={pick("cedula", employee?.cedula)} required inputMode="numeric" hint="Solo números, sin puntos ni espacios." />
        </Pair>
        <Pair>
          <TextInput name="firstName" label="Nombres" defaultValue={pick("firstName", employee?.firstName)} required />
          <TextInput name="lastName" label="Apellidos" defaultValue={pick("lastName", employee?.lastName)} required />
        </Pair>
        <Pair>
          <TextInput name="idIssuePlace" label="Lugar de expedición" defaultValue={pick("idIssuePlace", employee?.idIssuePlace)} placeholder="Chiquinquirá, Boyacá" />
          <TextInput name="folderNumber" label="N° de carpeta" defaultValue={pick("folderNumber", employee?.folderNumber)} />
        </Pair>
        <Pair>
          <TextInput name="phone" label="Celular" defaultValue={pick("phone", employee?.phone)} required inputMode="tel" />
          <TextInput name="landline" label="Teléfono" defaultValue={pick("landline", employee?.landline)} inputMode="tel" />
        </Pair>
        <Field label="Sexo" htmlFor="gender">
          <NativeSelect id="gender" name="gender" defaultValue={pick("gender", employee?.gender) ?? ""} aria-describedby="gender-hint">
            <option value="">Sin registrar</option>
            {Object.entries(GENDER_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
          <p id="gender-hint" className="text-xs text-muted-foreground">Los documentos lo usan para decir «señor» o «señora».</p>
        </Field>
        <TextInput name="email" label="Correo" defaultValue={pick("email", employee?.email)} inputMode="email" placeholder="usuario@dominio.com" />
        <TextInput name="address" label="Dirección de residencia" defaultValue={pick("address", employee?.address)} />
      </Section>

      <Section title="Información laboral">
        <Pair>
          <Field label="Empresa" htmlFor="companyId" required>
            <NativeSelect id="companyId" name="companyId" defaultValue={pick("companyId", employee?.companyId) ?? ""} required>
              <option value="" disabled>
                Elige la empresa
              </option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <TextInput name="position" label="Cargo" defaultValue={pick("position", employee?.position)} required />
        </Pair>
        <Pair>
          <TextInput name="workLocation" label="Lugar de trabajo" defaultValue={pick("workLocation", employee?.workLocation)} />
          <TextInput name="municipality" label="Municipio" defaultValue={pick("municipality", employee?.municipality)} placeholder="Chiquinquirá, Boyacá" />
        </Pair>
        <TextInput name="workSchedule" label="Horario" defaultValue={pick("workSchedule", employee?.workSchedule)} placeholder="6:00am - 4:00pm" />
        <Pair>
          <Field label="Fecha de ingreso" htmlFor="hireDate" required>
            <Input id="hireDate" name="hireDate" type="date" defaultValue={pick("hireDate", employee?.hireDate) ?? ""} required className="h-10 md:h-9" />
          </Field>
          <Field label="Inicio de contrato" htmlFor="contractStartDate" hint="Fecha del contrato vigente; puede ser distinta a la de ingreso.">
            <Input id="contractStartDate" name="contractStartDate" type="date" defaultValue={pick("contractStartDate", employee?.contractStartDate) ?? ""} className="h-10 md:h-9" />
          </Field>
        </Pair>
        <Pair>
          <Field label="Tipo de contrato" htmlFor="contractType" required>
            <NativeSelect id="contractType" name="contractType" value={contractType} onChange={(e) => setContractType(e.target.value)}>
              {Object.entries(CONTRACT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field
            label="Fin de contrato"
            htmlFor="contractEndDate"
            required={contractType === "fijo"}
            hint={contractType === "fijo" ? undefined : "Un contrato indefinido no tiene fecha límite."}
          >
            <Input
              id="contractEndDate"
              name="contractEndDate"
              type="date"
              defaultValue={pick("contractEndDate", employee?.contractEndDate) ?? ""}
              disabled={contractType !== "fijo"}
              required={contractType === "fijo"}
              className="h-10 md:h-9"
            />
          </Field>
        </Pair>
        <Field label="Nota de contrato" htmlFor="contractNote" hint="Por ejemplo: renovar 3 meses, pasa a indefinido.">
          <Textarea id="contractNote" name="contractNote" rows={2} maxLength={300} defaultValue={pick("contractNote", employee?.contractNote) ?? ""} />
        </Field>
        <Pair>
          <Field label="Estado" htmlFor="status" hint="Con fecha de salida el estado pasa a Retirado.">
            <NativeSelect id="status" name="status" defaultValue={pick("status", employee?.status) ?? "activo"}>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Fecha de salida" htmlFor="exitDate" hint="Déjala vacía mientras siga activo.">
            <Input id="exitDate" name="exitDate" type="date" defaultValue={pick("exitDate", employee?.exitDate) ?? ""} className="h-10 md:h-9" />
          </Field>
        </Pair>
      </Section>

      <Section title="Seguridad social">
        <Pair>
          <TextInput name="eps" label="EPS" defaultValue={pick("eps", employee?.eps)} />
          <TextInput name="arl" label="ARL" defaultValue={pick("arl", employee?.arl)} />
        </Pair>
        <Pair>
          <TextInput name="pensionFund" label="Fondo de pensiones" defaultValue={pick("pensionFund", employee?.pensionFund)} />
          <TextInput name="severanceFund" label="Fondo de cesantías" defaultValue={pick("severanceFund", employee?.severanceFund)} />
        </Pair>
        <TextInput name="compensationFund" label="Caja de compensación" defaultValue={pick("compensationFund", employee?.compensationFund)} />
        <Pair>
          <Field label="¿Tiene exámenes médicos?" htmlFor="hasMedicalExam">
            <NativeSelect id="hasMedicalExam" name="hasMedicalExam" value={hasExam ? "si" : "no"} onChange={(e) => setHasExam(e.target.value === "si")}>
              <option value="no">No</option>
              <option value="si">Sí</option>
            </NativeSelect>
          </Field>
          <Field label="Fecha del examen" htmlFor="medicalExamDate" required={hasExam}>
            <Input id="medicalExamDate" name="medicalExamDate" type="date" defaultValue={pick("medicalExamDate", employee?.medicalExamDate) ?? ""} disabled={!hasExam} required={hasExam} className="h-10 md:h-9" />
          </Field>
        </Pair>
      </Section>

      <Section title="Cuenta de nómina">
        <Pair>
          <TextInput name="bankName" label="Banco" defaultValue={pick("bankName", employee?.bankName)} />
          <Field label="Tipo de cuenta" htmlFor="bankAccountType">
            <NativeSelect id="bankAccountType" name="bankAccountType" defaultValue={pick("bankAccountType", employee?.bankAccountType) ?? ""}>
              <option value="">Sin definir</option>
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </Pair>
        <TextInput name="bankAccountNumber" label="Número de cuenta" defaultValue={pick("bankAccountNumber", employee?.bankAccountNumber)} inputMode="numeric" hint="Puede incluir guiones." />
      </Section>

      <Section title="Contactos de emergencia">
        <TextInput name="contact1Name" label="Contacto 1 · Nombre" defaultValue={pick("contact1Name", employee?.contact1Name)} />
        <Pair>
          <TextInput name="contact1Relationship" label="Parentesco" defaultValue={pick("contact1Relationship", employee?.contact1Relationship)} placeholder="Madre, esposo(a)…" />
          <TextInput name="contact1Phone" label="Teléfono" defaultValue={pick("contact1Phone", employee?.contact1Phone)} inputMode="tel" />
        </Pair>
        <TextInput name="contact2Name" label="Contacto 2 · Nombre" defaultValue={pick("contact2Name", employee?.contact2Name)} />
        <Pair>
          <TextInput name="contact2Relationship" label="Parentesco" defaultValue={pick("contact2Relationship", employee?.contact2Relationship)} placeholder="Hermano(a), hijo(a)…" />
          <TextInput name="contact2Phone" label="Teléfono" defaultValue={pick("contact2Phone", employee?.contact2Phone)} inputMode="tel" />
        </Pair>
      </Section>

      <Section title="Observaciones">
        <Field label="Observaciones" htmlFor="notes">
          <Textarea id="notes" name="notes" rows={3} maxLength={500} defaultValue={pick("notes", employee?.notes) ?? ""} />
        </Field>
      </Section>
    </ActionForm>
  );
}
