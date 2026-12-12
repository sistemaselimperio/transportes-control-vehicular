/**
 * Commands of human resources. Rules live in the domain and the schemas; this layer talks to the
 * ports and turns a refusal into a `HumanResourcesError`. Every command runs after the action has
 * checked `requireHumanResources()`.
 */
import type { IsoDate } from "@/modules/shared/domain/dates";
import { HumanResourcesError, type CompanyOption, type EmployeeValues, type TerminationValues } from "../domain/employee";
import {
  dedupeByCedula,
  matchCompany,
  toEmployeeInsert,
  toEmployeeUpdate,
  type EmployeeImportInsert,
  type EmployeeImportUpdate,
  type ImportIssue,
  type ParseResult,
} from "../domain/employee-import";

/** The batch row an import leaves behind (its counts are known only once the rows are written). */
export interface ImportBatchValues {
  fileName: string;
  totalRows: number;
  /** How many warnings the file had (`issues` keeps only the first ones). */
  errorCount: number;
  issues: ImportIssue[];
  createdBy: string;
}

/** One employee of an import: what to insert if the cédula is new, what to change if it exists. */
export interface ImportRowWrite {
  insert: EmployeeImportInsert;
  update: EmployeeImportUpdate;
}

export interface ImportPlan {
  rows: ImportRowWrite[];
  batch: ImportBatchValues;
}

export interface HumanResourcesPorts {
  listCompanies(): Promise<CompanyOption[]>;
  /** The id of the employee with this cédula, if any. */
  findEmployeeIdByCedula(cedula: string): Promise<string | null>;
  insertEmployee(values: EmployeeValues): Promise<{ id: string }>;
  /** False when the employee does not exist. */
  updateEmployee(id: string, values: EmployeeValues): Promise<boolean>;
  findEmployeeForTermination(id: string): Promise<{ status: string; hireDate: IsoDate | null } | null>;
  /** Inserts the termination and marks the employee as retired, both or none. */
  registerTermination(employeeId: string, values: TerminationValues): Promise<void>;
  /** The cédulas among these that already belong to an employee. */
  findExistingCedulas(cedulas: readonly string[]): Promise<Set<string>>;
  /** Creates or updates every row by cédula and records the batch, all in one transaction. */
  applyImport(plan: ImportPlan): Promise<{ created: number; updated: number }>;
}

/** What the user sees before confirming an import: counts and warnings, never the employees themselves. */
export interface ImportPreview {
  totalRows: number;
  creates: number;
  updates: number;
  detected: string[];
  missing: string[];
  sheets: string[];
  issueCount: number;
  /** The first warnings only. */
  issues: ImportIssue[];
}

const MAX_PREVIEW_ISSUES = 50;
/** The batch keeps the first warnings only, as the legacy app did. */
const MAX_BATCH_ISSUES = 200;

const GONE = "El empleado ya no existe.";

export function createHumanResourcesCommands(ports: HumanResourcesPorts) {
  async function assertCedulaFree(cedula: string, exceptId: string | null): Promise<void> {
    const owner = await ports.findEmployeeIdByCedula(cedula);
    if (owner !== null && owner !== exceptId) throw new HumanResourcesError("Ya existe un empleado con ese número de documento.");
  }

  return {
    async createEmployee(values: EmployeeValues): Promise<{ id: string }> {
      await assertCedulaFree(values.cedula, null);
      return ports.insertEmployee(values);
    },

    async updateEmployee(id: string, values: EmployeeValues): Promise<void> {
      await assertCedulaFree(values.cedula, id);
      if (!(await ports.updateEmployee(id, values))) throw new HumanResourcesError(GONE);
    },

    /** Registers a retirement: the termination is stored and the employee becomes retired with that exit date. */
    async registerTermination(employeeId: string, values: TerminationValues): Promise<void> {
      const employee = await ports.findEmployeeForTermination(employeeId);
      if (!employee) throw new HumanResourcesError(GONE);
      if (employee.status === "retirado") throw new HumanResourcesError("El empleado ya está retirado.");
      if (employee.hireDate && values.exitDate < employee.hireDate) {
        throw new HumanResourcesError("La fecha de salida no puede ser anterior a la de ingreso.");
      }
      await ports.registerTermination(employeeId, values);
    },

    async previewImport(parsed: ParseResult): Promise<ImportPreview> {
      const rows = dedupeByCedula(parsed.rows);
      const existing = await ports.findExistingCedulas(rows.map((r) => r.cedula));
      const updates = rows.filter((r) => existing.has(r.cedula)).length;
      return {
        totalRows: parsed.rows.length,
        creates: rows.length - updates,
        updates,
        detected: parsed.detected,
        missing: parsed.missing,
        sheets: parsed.sheets,
        issueCount: parsed.issues.length,
        issues: parsed.issues.slice(0, MAX_PREVIEW_ISSUES),
      };
    },

    /** Writes the whole file in one transaction: either every employee and the batch are saved, or nothing is. */
    async confirmImport(actor: { userId: string }, fileName: string, parsed: ParseResult): Promise<{ created: number; updated: number; errors: number }> {
      if (parsed.rows.length === 0) throw new HumanResourcesError("No se encontraron filas con la columna Cédula.");
      const companies = await ports.listCompanies();
      const rows = dedupeByCedula(parsed.rows).map((row) => {
        const companyId = matchCompany(row.sheet, companies);
        return { insert: toEmployeeInsert(row, companyId), update: toEmployeeUpdate(row, companyId) };
      });
      const { created, updated } = await ports.applyImport({
        rows,
        batch: {
          fileName,
          totalRows: parsed.rows.length,
          errorCount: parsed.issues.length,
          issues: parsed.issues.slice(0, MAX_BATCH_ISSUES),
          createdBy: actor.userId,
        },
      });
      return { created, updated, errors: parsed.issues.length };
    },
  };
}
