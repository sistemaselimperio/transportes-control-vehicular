/** Employee and termination shapes shared by the commands, the repository and the screens, plus their labels. */
import type { IsoDate } from "@/modules/shared/domain/dates";

export const ID_TYPES = ["cc", "ppt"] as const;
export const GENDERS = ["hombre", "mujer"] as const;
export const CONTRACT_TYPES = ["fijo", "indefinido"] as const;
export const EMPLOYEE_STATUSES = ["activo", "retirado"] as const;
export const ACCOUNT_TYPES = ["ahorros", "corriente"] as const;
export const TERMINATION_TYPES = ["vencimiento", "renuncia", "justa_causa"] as const;

export type IdType = (typeof ID_TYPES)[number];
export type Gender = (typeof GENDERS)[number];
export type ContractType = (typeof CONTRACT_TYPES)[number];
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type TerminationType = (typeof TERMINATION_TYPES)[number];

export const ID_TYPE_LABELS: Record<string, string> = {
  cc: "Cédula de ciudadanía",
  ppt: "Permiso por Protección Temporal (PPT)",
};

export const GENDER_LABELS: Record<string, string> = {
  hombre: "Hombre",
  mujer: "Mujer",
};

export const CONTRACT_TYPE_LABELS: Record<string, string> = {
  fijo: "Término fijo",
  indefinido: "Indefinido",
};

export const STATUS_LABELS: Record<string, string> = {
  activo: "Activo",
  retirado: "Retirado",
};

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  ahorros: "Ahorros",
  corriente: "Corriente",
};

export const TERMINATION_LABELS: Record<string, string> = {
  vencimiento: "Vencimiento de término",
  renuncia: "Renuncia",
  justa_causa: "Justa causa",
};

/** What a person types when creating or editing an employee, already validated. */
export interface EmployeeValues {
  cedula: string;
  idType: IdType;
  /** Only for the wording of the documents; null = not registered. */
  gender: Gender | null;
  idIssuePlace: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  phone: string;
  landline: string | null;
  address: string | null;
  folderNumber: string | null;
  contact1Name: string | null;
  contact1Relationship: string | null;
  contact1Phone: string | null;
  contact2Name: string | null;
  contact2Relationship: string | null;
  contact2Phone: string | null;
  bankName: string | null;
  bankAccountType: AccountType | null;
  bankAccountNumber: string | null;
  eps: string | null;
  pensionFund: string | null;
  severanceFund: string | null;
  arl: string | null;
  compensationFund: string | null;
  hasMedicalExam: boolean;
  medicalExamDate: IsoDate | null;
  companyId: string;
  position: string;
  workLocation: string | null;
  municipality: string | null;
  workSchedule: string | null;
  hireDate: IsoDate;
  contractStartDate: IsoDate | null;
  contractType: ContractType;
  contractEndDate: IsoDate | null;
  contractNote: string | null;
  exitDate: IsoDate | null;
  status: EmployeeStatus;
  notes: string | null;
}

/** A stored employee: what was imported can lack data the form requires, so most of it is nullable. */
export interface EmployeeRecord {
  id: string;
  cedula: string;
  idType: string;
  gender: Gender | null;
  idIssuePlace: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  landline: string | null;
  address: string | null;
  folderNumber: string | null;
  contact1Name: string | null;
  contact1Relationship: string | null;
  contact1Phone: string | null;
  contact2Name: string | null;
  contact2Relationship: string | null;
  contact2Phone: string | null;
  bankName: string | null;
  bankAccountType: string | null;
  bankAccountNumber: string | null;
  eps: string | null;
  pensionFund: string | null;
  severanceFund: string | null;
  arl: string | null;
  compensationFund: string | null;
  hasMedicalExam: boolean;
  medicalExamDate: IsoDate | null;
  companyId: string | null;
  position: string | null;
  workLocation: string | null;
  municipality: string | null;
  workSchedule: string | null;
  hireDate: IsoDate | null;
  contractStartDate: IsoDate | null;
  contractType: string;
  contractEndDate: IsoDate | null;
  contractNote: string | null;
  exitDate: IsoDate | null;
  status: string;
  notes: string | null;
}

export interface TerminationValues {
  type: TerminationType;
  exitDate: IsoDate;
  reason: string | null;
  settlementPaid: boolean;
  notes: string | null;
}

export interface TerminationRecord extends TerminationValues {
  id: string;
  employeeId: string;
}

export interface CompanyOption {
  id: string;
  name: string;
}

/** A past Excel import, newest first on the screen. */
export interface ImportBatchRecord {
  id: string;
  fileName: string;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  errorCount: number;
  createdAt: Date;
}

/** A refusal meant for the user (the message is shown as is). */
export class HumanResourcesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HumanResourcesError";
  }
}
