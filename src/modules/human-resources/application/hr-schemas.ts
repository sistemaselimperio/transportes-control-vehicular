/** Zod schemas that parse the raw form values (strings) of the human-resources forms. */
import { z } from "zod";
import { dateField, textField } from "@/modules/vehicles/application/vehicle-action-schemas";
import { ACCOUNT_TYPES, CONTRACT_TYPES, EMPLOYEE_STATUSES, GENDERS, ID_TYPES, TERMINATION_TYPES, type EmployeeValues, type TerminationValues } from "../domain/employee";

const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PHONE = /^\+?\d{6,15}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME = /^[\p{L}' ]{2,}$/u;
const SCHEDULE = /\d\s*(:\d{2})?\s*(am|pm)?\s*[-–a]\s*\d/i;

const trimmed = z
  .string()
  .default("")
  .transform((v) => v.trim());

const required = (message: string) => trimmed.refine((v) => v !== "", message);

/** Optional text with a length limit. */
const limitedText = (max: number, message: string) => textField.refine((v) => v === null || v.length <= max, message);

/** Optional ISO calendar date: blank means "not provided". */
const optionalDate = (label: string) =>
  z
    .string()
    .default("")
    .refine((v) => v === "" || (VALID_DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))), `${label}: ingresa una fecha válida.`)
    .transform((v) => (v === "" ? null : v));

/** Optional phone: blank, or digits that may include +, spaces and hyphens. */
const optionalPhone = (message: string) =>
  textField.refine((v) => v === null || PHONE.test(v.replace(/[\s-]/g, "")), message);

const checkbox = z
  .string()
  .default("")
  .transform((v) => v === "on" || v === "true");

export const idSchema = z.uuid();

export const employeeSchema = z
  .object({
    cedula: required("El número de documento es obligatorio.").refine((v) => /^\d{5,15}$/.test(v), "El número de documento debe tener solo números (5 a 15)."),
    idType: z.enum(ID_TYPES, "Elige el tipo de documento."),
    gender: z.preprocess((v) => v || null, z.enum(GENDERS, "Elige si es hombre o mujer.").nullable()),
    idIssuePlace: textField,
    firstName: trimmed.refine((v) => NAME.test(v), "Los nombres deben tener mínimo 2 letras."),
    lastName: trimmed.refine((v) => NAME.test(v), "Los apellidos deben tener mínimo 2 letras."),
    email: textField.refine((v) => v === null || EMAIL.test(v), "El correo no es válido (ej: usuario@dominio.com)."),
    phone: required("El celular es obligatorio.").refine((v) => PHONE.test(v.replace(/[\s-]/g, "")), "El celular debe tener solo números (puede incluir +57)."),
    landline: optionalPhone("El teléfono debe tener solo números."),
    address: textField,
    folderNumber: textField,
    contact1Name: textField,
    contact1Relationship: textField,
    contact1Phone: optionalPhone("El teléfono del contacto 1 debe tener solo números."),
    contact2Name: textField,
    contact2Relationship: textField,
    contact2Phone: optionalPhone("El teléfono del contacto 2 debe tener solo números."),
    bankName: textField,
    bankAccountType: z
      .string()
      .default("")
      .pipe(z.union([z.literal(""), z.enum(ACCOUNT_TYPES)], "Elige el tipo de cuenta."))
      .transform((v) => (v === "" ? null : v)),
    bankAccountNumber: textField.refine((v) => v === null || /^[\d\s-]{4,30}$/.test(v), "El número de cuenta debe tener solo números (puede incluir guiones)."),
    eps: textField,
    pensionFund: textField,
    severanceFund: textField,
    arl: textField,
    compensationFund: textField,
    hasMedicalExam: z
      .string()
      .default("no")
      .transform((v) => v === "si"),
    medicalExamDate: optionalDate("La fecha del examen"),
    companyId: z
      .string()
      .default("")
      .refine((v) => z.uuid().safeParse(v).success, "Elige la empresa."),
    position: required("El cargo es obligatorio."),
    workLocation: textField,
    municipality: textField,
    workSchedule: textField.refine((v) => v === null || SCHEDULE.test(v), "El horario debe tener el formato 6:00am - 4:00pm."),
    hireDate: dateField("La fecha de ingreso"),
    contractStartDate: optionalDate("El inicio de contrato"),
    contractType: z.enum(CONTRACT_TYPES, "Elige el tipo de contrato."),
    contractEndDate: optionalDate("El fin de contrato"),
    contractNote: limitedText(300, "La nota de contrato puede tener hasta 300 caracteres."),
    exitDate: optionalDate("La fecha de salida"),
    status: z.enum(EMPLOYEE_STATUSES, "Elige el estado.").default("activo"),
    notes: limitedText(500, "Las observaciones pueden tener hasta 500 caracteres."),
  })
  .superRefine((v, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.hasMedicalExam && !v.medicalExamDate) fail("medicalExamDate", "Ingresa la fecha del examen médico.");
    if (v.contractType === "fijo") {
      if (!v.contractEndDate) fail("contractEndDate", "El fin de contrato es obligatorio en contratos a término fijo.");
      else if (v.contractEndDate <= v.hireDate) fail("contractEndDate", "El fin de contrato debe ser posterior a la fecha de ingreso.");
    }
    if (v.exitDate && v.exitDate < v.hireDate) fail("exitDate", "La fecha de salida no puede ser anterior a la de ingreso.");
    if (v.status === "retirado" && !v.exitDate) fail("exitDate", "Ingresa la fecha de salida para marcar como retirado.");
  })
  .transform(
    (v): EmployeeValues => ({
      ...v,
      fullName: `${v.firstName} ${v.lastName}`,
      medicalExamDate: v.hasMedicalExam ? v.medicalExamDate : null,
      // An indefinite contract has no end date.
      contractEndDate: v.contractType === "indefinido" ? null : v.contractEndDate,
      // An exit date means the employee already left, as in the legacy app.
      status: v.exitDate ? "retirado" : v.status,
    }),
  );

export const terminationSchema = z
  .object({
    type: z.enum(TERMINATION_TYPES, "Elige el motivo de salida."),
    exitDate: dateField("La fecha de salida"),
    reason: limitedText(500, "El detalle puede tener hasta 500 caracteres."),
    settlementPaid: checkbox,
    notes: limitedText(500, "Las observaciones pueden tener hasta 500 caracteres."),
  })
  .transform((v): TerminationValues => v);
