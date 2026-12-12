/** The employee Excel exports (base, current selection and the personal sheet), as sheets of blocks. Pure. */
import { isFixedTerm } from "./contract";
import { fmtDate } from "./document-dates";
import { ACCOUNT_TYPE_LABELS, CONTRACT_TYPE_LABELS, ID_TYPE_LABELS, type EmployeeRecord } from "./employee";
import type { SheetSpec } from "./sheet-blocks";

/** The columns of the lists the exports read; `phone`, `workLocation` and `workSchedule` only the base export needs. */
export interface ExportRow {
  cedula: string;
  fullName: string;
  companyId: string | null;
  position: string | null;
  hireDate: string | null;
  contractType: string;
  contractEndDate: string | null;
  exitDate: string | null;
  status: string;
  phone?: string | null;
  workLocation?: string | null;
  workSchedule?: string | null;
}

type Companies = readonly { id: string; name: string }[];

const status = (value: string) => (value === "activo" ? "Activo" : "Retirado");
const companyOf = (row: { companyId: string | null }, companies: Companies) => (row.companyId ? (companies.find((c) => c.id === row.companyId)?.name ?? "") : "");
/** "fijo" or "indefinido"; when empty it is inferred from the end date (as the contract rules do). */
const contractTypeOf = (row: { contractType: string; contractEndDate: string | null }) => row.contractType || (row.contractEndDate ? "fijo" : "indefinido");
const fixedTerm = (row: { contractType: string; contractEndDate: string | null }) => isFixedTerm({ contractType: contractTypeOf(row), contractEndDate: row.contractEndDate });

/** "Exportar datos a Excel": every employee, with the contact and work data. */
export function baseSheet(rows: readonly ExportRow[], companies: Companies): SheetSpec[] {
  return [
    {
      name: "Empleados",
      blocks: [
        {
          title: "BASE DE EMPLEADOS — GRUPO EL IMPERIO",
          header: ["Cédula", "Nombre", "Empresa", "Cargo", "Ingreso", "Fin contrato", "Salida", "Celular", "Lugar de trabajo", "Horario", "Estado"],
          rows: rows.map((e) => [
            e.cedula,
            e.fullName,
            companyOf(e, companies),
            e.position ?? "",
            fmtDate(e.hireDate),
            fixedTerm(e) ? fmtDate(e.contractEndDate) : "Indefinido",
            e.exitDate ? fmtDate(e.exitDate) : "",
            e.phone ?? "",
            e.workLocation ?? "",
            e.workSchedule ?? "",
            status(e.status),
          ]),
        },
      ],
    },
  ];
}

/** "Exportar" of the list: the employees the current filters leave. */
export function selectionSheet(rows: readonly ExportRow[], companies: Companies): SheetSpec[] {
  return [
    {
      name: "Empleados",
      blocks: [
        {
          title: "EMPLEADOS (SELECCIÓN ACTUAL)",
          header: ["Cédula", "Nombre", "Empresa", "Cargo", "Ingreso", "Tipo de contrato", "Fin contrato", "Estado"],
          rows: rows.map((e) => [
            e.cedula,
            e.fullName,
            companyOf(e, companies),
            e.position ?? "",
            fmtDate(e.hireDate),
            CONTRACT_TYPE_LABELS[contractTypeOf(e)] ?? "",
            fixedTerm(e) ? fmtDate(e.contractEndDate) : "—",
            status(e.status),
          ]),
        },
      ],
    },
  ];
}

export interface EmployeeSheetInput {
  employee: EmployeeRecord;
  year: number;
  quincenas: readonly { label: string; baseDays: number; leaveDays: number; incapacityDays: number; vacationDays: number; workedDays: number }[];
  vacationRows: readonly { year: number; entitled: number; used: number; balance: number }[];
}

/** The personal sheet of one employee, including the bank and affiliation data (sensitive: only for the HR flag). */
export function employeeSheet({ employee: e, year, quincenas, vacationRows }: EmployeeSheetInput): SheetSpec {
  const contact = (name: string | null, relationship: string | null, phone: string | null) => [name, relationship, phone].filter(Boolean).join(" · ");
  return {
    name: "Hoja de vida",
    blocks: [
      {
        title: `HOJA LABORAL — ${e.fullName.toUpperCase()}`,
        header: ["Campo", "Valor"],
        rows: [
          ["Tipo de documento", ID_TYPE_LABELS[e.idType || "cc"] ?? ""],
          ["N° de documento", e.cedula],
          ["Lugar de expedición", e.idIssuePlace ?? ""],
          ["Dirección de residencia", e.address ?? ""],
          ["Contacto 1", contact(e.contact1Name, e.contact1Relationship, e.contact1Phone)],
          ["Contacto 2", contact(e.contact2Name, e.contact2Relationship, e.contact2Phone)],
          ["Banco", e.bankName ?? ""],
          ["Tipo de cuenta", e.bankAccountType ? (ACCOUNT_TYPE_LABELS[e.bankAccountType] ?? e.bankAccountType) : ""],
          ["Cuenta de nómina", e.bankAccountNumber ?? ""],
          ["EPS", e.eps ?? ""],
          ["Fondo de pensiones", e.pensionFund ?? ""],
          ["Fondo de cesantías", e.severanceFund ?? ""],
          ["ARL", e.arl ?? ""],
          ["Caja de compensación", e.compensationFund ?? ""],
          ["Exámenes médicos", e.hasMedicalExam ? "Sí" : "No"],
          ["Fecha examen médico", e.medicalExamDate ? fmtDate(e.medicalExamDate) : ""],
          ["Cargo", e.position ?? ""],
          ["Ingreso", fmtDate(e.hireDate)],
          ["Tipo de contrato", CONTRACT_TYPE_LABELS[contractTypeOf(e)] ?? ""],
          ["Fin contrato", fixedTerm(e) ? fmtDate(e.contractEndDate) : "—"],
          ["Estado", status(e.status)],
        ],
      },
      {
        title: `QUINCENAS ${year}`,
        header: ["Quincena", "Base", "Permisos", "Incapacidad", "Vacaciones", "Trabajados"],
        rows: quincenas.map((q) => [q.label, q.baseDays, q.leaveDays, q.incapacityDays, q.vacationDays, q.workedDays]),
      },
      { title: "VACACIONES", header: ["Año", "Derecho", "Tomados", "Saldo"], rows: vacationRows.map((r) => [r.year, r.entitled, r.used, r.balance]) },
    ],
  };
}

/** "Hoja_<cédula>.xlsx" with only safe characters, since it goes into a header. */
export function employeeFileName(cedula: string): string {
  return `Hoja_${cedula.replace(/[^A-Za-z0-9_-]/g, "") || "empleado"}.xlsx`;
}
