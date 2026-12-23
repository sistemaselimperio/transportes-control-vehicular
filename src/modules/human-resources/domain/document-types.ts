/**
 * The data the documents page works with, as plain camelCase shapes. They are the subset of an employee and
 * a company that the document texts and PDFs read; the repository builds them from the tables.
 */

import type { Gender } from "./employee";

export interface DocumentEmployee {
  id: string;
  fullName: string;
  firstName: string | null;
  lastName: string | null;
  cedula: string;
  companyId: string | null;
  position: string;
  hireDate: string | null;
  contractEndDate: string | null;
  exitDate: string | null;
  phone: string | null;
  landline: string | null;
  idType: string | null;
  gender: Gender | null;
  email: string | null;
  municipality: string | null;
  workLocation: string | null;
  workSchedule: string | null;
  address: string | null;
  /** "fijo" or "indefinido". */
  contractType: string | null;
  /** Where the ID was issued. */
  idIssuePlace: string | null;
  /** The payroll account. */
  bankName: string | null;
  bankAccountType: string | null;
  bankAccountNumber: string | null;
}

export interface DocumentCompany {
  id: string;
  name: string;
  nit: string | null;
  /** Where the logo lives: an object path on the server, a guarded URL (or null) on the screen. */
  logoPath: string | null;
  /** Employer data the letters print. */
  legalRepresentative: string | null;
  address: string | null;
  city: string | null;
}

/** What the template pickers need to know about a template. */
export interface TemplateLike {
  category?: string | null;
  name?: string | null;
}
