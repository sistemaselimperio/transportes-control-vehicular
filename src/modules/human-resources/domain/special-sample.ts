/** A special document filled for nobody: what its template looks like before an employee is chosen. */
import type { AnyDocumentSpec } from "./document-kinds";
import type { DocumentCompany, DocumentEmployee } from "./document-types";

/** The line printed where the employee's data will go (the same blank the text templates show). */
export const BLANK = "________";

export const blankEmployee: DocumentEmployee = {
  id: "",
  fullName: BLANK,
  firstName: null,
  lastName: null,
  cedula: BLANK,
  companyId: null,
  position: BLANK,
  hireDate: null,
  contractEndDate: null,
  exitDate: null,
  phone: null,
  landline: null,
  idType: null,
  gender: null,
  email: null,
  municipality: null,
  workLocation: null,
  workSchedule: null,
  address: null,
  contractType: null,
  idIssuePlace: null,
  bankName: null,
  bankAccountType: null,
  bankAccountNumber: null,
};

/** The input a special document starts with for the blank employee, under `company` when the template has one. */
export function sampleInput(spec: AnyDocumentSpec, companies: readonly DocumentCompany[], company?: DocumentCompany): unknown {
  return spec.defaults({ employee: { ...blankEmployee, companyId: company?.id ?? null }, company, companies });
}
