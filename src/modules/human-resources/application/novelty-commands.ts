/**
 * Commands of the employee novelties: incapacities (with certificate), leaves, licenses, vacations,
 * vacation entitlements, base days of a quincena and the holiday sync. The calculations live in the
 * domain; this layer talks to the ports and turns a refusal into a `HumanResourcesError`. Every
 * command runs after its action has checked `requireHumanResources()`.
 */
import { sniffFileKind } from "@/modules/shared/domain/file-kind";
import { HumanResourcesError } from "../domain/employee";
import { parseNagerHolidays } from "../domain/holidays";
import type {
  EmploymentSpan,
  EntitlementRecord,
  HolidayRecord,
  IncapacityRecord,
  IncapacityValues,
  LeaveRecord,
  LeaveValues,
  LicenseRecord,
  LicenseValues,
  VacationRecord,
  VacationValues,
} from "../domain/novelty";
import { buildVacationSummary, recalcEntitlement, validateVacationLeave } from "../domain/vacation";
import { workingDaysInclusive, type HolidaySet } from "../domain/workdays";

/** What a row stores when it is written (the id and the employee are given apart). */
export type IncapacityWrite = IncapacityValues & { certificatePath: string | null };
export type LeaveWrite = Omit<LeaveValues, "days"> & { days: number };
export type LicenseWrite = LicenseValues & { days: number };
export type VacationWrite = Omit<VacationValues, "confirmExcess"> & { year: number; days: number };

export interface NoveltyPorts {
  /** The hire and exit dates of an employee, or null when it does not exist. */
  findEmployeeSpan(employeeId: string): Promise<EmploymentSpan | null>;
  /** Every stored holiday date. */
  loadHolidayDates(): Promise<HolidaySet>;

  findIncapacity(id: string): Promise<IncapacityRecord | null>;
  insertIncapacity(employeeId: string, values: IncapacityWrite): Promise<{ id: string }>;
  /** False when the row does not exist. */
  updateIncapacity(id: string, values: IncapacityWrite): Promise<boolean>;
  deleteIncapacity(id: string): Promise<boolean>;

  listLeaves(employeeId: string): Promise<LeaveRecord[]>;
  findLeave(id: string): Promise<LeaveRecord | null>;
  insertLeave(employeeId: string, values: LeaveWrite): Promise<{ id: string }>;
  updateLeave(id: string, values: LeaveWrite): Promise<boolean>;
  deleteLeave(id: string): Promise<boolean>;

  findLicense(id: string): Promise<LicenseRecord | null>;
  insertLicense(employeeId: string, values: LicenseWrite): Promise<{ id: string }>;
  updateLicense(id: string, values: LicenseWrite): Promise<boolean>;
  deleteLicense(id: string): Promise<boolean>;

  listVacations(employeeId: string): Promise<VacationRecord[]>;
  findVacation(id: string): Promise<VacationRecord | null>;
  insertVacation(employeeId: string, values: VacationWrite): Promise<{ id: string }>;
  updateVacation(id: string, values: VacationWrite): Promise<boolean>;
  deleteVacation(id: string): Promise<boolean>;

  listEntitlements(employeeId: string): Promise<EntitlementRecord[]>;
  /** Creates the row of that employee and year or updates its days. */
  upsertEntitlement(employeeId: string, year: number, days: number): Promise<void>;

  upsertPayrollBase(employeeId: string, periodKey: string, baseDays: number): Promise<void>;
  deletePayrollBase(employeeId: string, periodKey: string): Promise<void>;

  /** Creates or updates holidays by date. */
  upsertHolidays(rows: readonly HolidayRecord[]): Promise<void>;
}

/** The bytes of certificates; the paths are chosen by the commands. */
export interface CertificateStorage {
  put(path: string, data: Buffer, mimeType: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
}

/** The certificate of an incapacity as it arrives from a form. */
export interface CertificateUpload {
  name: string;
  data: Buffer;
}

export interface NoveltyDeps {
  ports: NoveltyPorts;
  storage: CertificateStorage;
  /** The raw answer of the holiday service for a year; throws when it cannot be reached. */
  holidayFeed(year: number): Promise<unknown>;
  /** Today as an ISO day in Bogotá. */
  today(): string;
  now(): Date;
}

/** Where the certificates live in the files bucket (the legacy bucket's files move under it). */
export const CERTIFICATE_PREFIX = "rrhh/certificados";

/** The certificate limit sits below the 4.5 MB body limit of the server actions. */
const MAX_CERTIFICATE_BYTES = 4 * 1024 * 1024;

const GONE_EMPLOYEE = "El empleado ya no existe.";
const GONE_NOVELTY = "La novedad ya no existe.";

/** `rrhh/certificados/<employee>/<timestamp>_<name>`, with the name reduced to safe characters. */
export function certificatePathFor(employeeId: string, fileName: string, now: Date): string {
  const safe = fileName.replace(/[^\w.-]+/g, "_").slice(-100);
  return `${CERTIFICATE_PREFIX}/${employeeId}/${now.getTime()}_${safe}`;
}

export function createNoveltyCommands(deps: NoveltyDeps) {
  const { ports, storage } = deps;

  async function requireEmployee(employeeId: string): Promise<EmploymentSpan> {
    const span = await ports.findEmployeeSpan(employeeId);
    if (!span) throw new HumanResourcesError(GONE_EMPLOYEE);
    return span;
  }

  /** Removing a file is housekeeping: a failure must not undo or hide the change that already happened. */
  async function removeQuietly(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      await storage.remove(paths);
    } catch (error) {
      console.error("certificate cleanup failed", error);
    }
  }

  async function storeCertificate(employeeId: string, file: CertificateUpload): Promise<string> {
    if (file.data.length === 0) throw new HumanResourcesError("El certificado está vacío.");
    if (file.data.length > MAX_CERTIFICATE_BYTES) throw new HumanResourcesError("El certificado supera el límite de 4 MB.");
    const kind = sniffFileKind(file.data);
    if (!kind) throw new HumanResourcesError("El certificado debe ser un PDF o una imagen (JPG, PNG o WebP).");
    const path = certificatePathFor(employeeId, file.name, deps.now());
    await storage.put(path, file.data, kind.mimeType);
    return path;
  }

  /**
   * The balance a leave that discounts vacation is checked against. As in the legacy dialog, the
   * registered vacation periods are NOT subtracted (only the accrual and the other leaves count).
   */
  async function leaveBalance(employeeId: string, span: EmploymentSpan, holidays: HolidaySet, exceptLeaveId: string | null): Promise<number> {
    const [entitlements, leaves] = await Promise.all([ports.listEntitlements(employeeId), ports.listLeaves(employeeId)]);
    return buildVacationSummary({
      employee: span,
      entitlements,
      leaves: leaves.filter((l) => l.id !== exceptLeaveId),
      vacations: [],
      today: deps.today(),
      holidays,
    }).available;
  }

  /** Checks a leave and returns the days to store and the warning, if any. */
  async function prepareLeave(employeeId: string, values: LeaveValues, exceptLeaveId: string | null): Promise<{ write: LeaveWrite; warning: string | null }> {
    const span = await requireEmployee(employeeId);
    const holidays = await ports.loadHolidayDates();
    const requested = values.days ?? workingDaysInclusive(values.startDate, values.endDate, holidays);
    if (requested <= 0) throw new HumanResourcesError("Revisa las fechas del permiso.");
    let warning: string | null = null;
    if (values.type === "vacaciones") {
      const check = validateVacationLeave(requested, await leaveBalance(employeeId, span, holidays, exceptLeaveId));
      if (check.blocked) throw new HumanResourcesError(check.message ?? "Permiso no permitido.");
      warning = check.message;
    }
    return { write: { ...values, days: requested }, warning };
  }

  async function prepareLicense(employeeId: string, values: LicenseValues): Promise<LicenseWrite> {
    await requireEmployee(employeeId);
    const days = workingDaysInclusive(values.startDate, values.endDate, await ports.loadHolidayDates());
    if (days <= 0) throw new HumanResourcesError("Revisa las fechas de la licencia.");
    return { ...values, days };
  }

  async function prepareVacation(employeeId: string, values: VacationValues, exceptVacationId: string | null): Promise<VacationWrite> {
    const span = await requireEmployee(employeeId);
    const holidays = await ports.loadHolidayDates();
    const days = workingDaysInclusive(values.startDate, values.endDate, holidays);
    if (days <= 0) throw new HumanResourcesError("Revisa las fechas del período.");

    const [vacations, entitlements, leaves] = await Promise.all([ports.listVacations(employeeId), ports.listEntitlements(employeeId), ports.listLeaves(employeeId)]);
    const others = vacations.filter((v) => v.id !== exceptVacationId);
    if (others.some((v) => v.startDate <= values.endDate && v.endDate >= values.startDate)) {
      throw new HumanResourcesError("Ya existe un período de vacaciones que se solapa con estas fechas.");
    }
    const { available } = buildVacationSummary({ employee: span, entitlements, leaves, vacations: others, today: deps.today(), holidays });
    if (days > available && !values.confirmExcess) {
      throw new HumanResourcesError(
        `Saldo insuficiente: intentas registrar ${days} días de vacaciones pero solo hay ${available} disponibles. Marca «Registrar de todos modos» para continuar; el exceso debería pagarse.`,
      );
    }
    return { startDate: values.startDate, endDate: values.endDate, destination: values.destination, notes: values.notes, year: Number(values.startDate.slice(0, 4)), days };
  }

  async function requireIncapacityDays(values: IncapacityValues): Promise<void> {
    const days = workingDaysInclusive(values.startDate, values.endDate, await ports.loadHolidayDates());
    if (days <= 0) throw new HumanResourcesError("Revisa las fechas de la incapacidad.");
  }

  return {
    /* ------------------------------- incapacities ------------------------------- */

    async createIncapacity(employeeId: string, values: IncapacityValues, file: CertificateUpload | null): Promise<void> {
      await requireEmployee(employeeId);
      await requireIncapacityDays(values);
      const certificatePath = file ? await storeCertificate(employeeId, file) : null;
      try {
        await ports.insertIncapacity(employeeId, { type: values.type, startDate: values.startDate, endDate: values.endDate, notes: values.notes, certificatePath });
      } catch (error) {
        if (certificatePath) await removeQuietly([certificatePath]);
        throw error;
      }
    },

    /** A new file replaces the certificate; `removeCertificate` drops it; otherwise it stays. */
    async updateIncapacity(id: string, values: IncapacityValues, options: { file: CertificateUpload | null; removeCertificate: boolean }): Promise<void> {
      const current = await ports.findIncapacity(id);
      if (!current) throw new HumanResourcesError(GONE_NOVELTY);
      await requireIncapacityDays(values);
      let certificatePath = options.removeCertificate ? null : current.certificatePath;
      const uploaded = options.file ? await storeCertificate(current.employeeId, options.file) : null;
      if (uploaded) certificatePath = uploaded;
      let updated: boolean;
      try {
        updated = await ports.updateIncapacity(id, { type: values.type, startDate: values.startDate, endDate: values.endDate, notes: values.notes, certificatePath });
      } catch (error) {
        if (uploaded) await removeQuietly([uploaded]);
        throw error;
      }
      if (!updated) {
        if (uploaded) await removeQuietly([uploaded]);
        throw new HumanResourcesError(GONE_NOVELTY);
      }
      if (current.certificatePath && current.certificatePath !== certificatePath) await removeQuietly([current.certificatePath]);
    },

    async deleteIncapacity(id: string): Promise<void> {
      const current = await ports.findIncapacity(id);
      if (!current || !(await ports.deleteIncapacity(id))) throw new HumanResourcesError(GONE_NOVELTY);
      if (current.certificatePath) await removeQuietly([current.certificatePath]);
    },

    /* ---------------------------------- leaves ---------------------------------- */

    async createLeave(employeeId: string, values: LeaveValues): Promise<{ id: string; warning: string | null }> {
      const { write, warning } = await prepareLeave(employeeId, values, null);
      const { id } = await ports.insertLeave(employeeId, write);
      return { id, warning };
    },

    async updateLeave(id: string, values: LeaveValues): Promise<{ warning: string | null }> {
      const current = await ports.findLeave(id);
      if (!current) throw new HumanResourcesError(GONE_NOVELTY);
      const { write, warning } = await prepareLeave(current.employeeId, values, id);
      if (!(await ports.updateLeave(id, write))) throw new HumanResourcesError(GONE_NOVELTY);
      return { warning };
    },

    async deleteLeave(id: string): Promise<void> {
      if (!(await ports.deleteLeave(id))) throw new HumanResourcesError(GONE_NOVELTY);
    },

    /* --------------------------------- licenses --------------------------------- */

    async createLicense(employeeId: string, values: LicenseValues): Promise<void> {
      await ports.insertLicense(employeeId, await prepareLicense(employeeId, values));
    },

    async updateLicense(id: string, values: LicenseValues): Promise<void> {
      const current = await ports.findLicense(id);
      if (!current) throw new HumanResourcesError(GONE_NOVELTY);
      if (!(await ports.updateLicense(id, await prepareLicense(current.employeeId, values)))) throw new HumanResourcesError(GONE_NOVELTY);
    },

    async deleteLicense(id: string): Promise<void> {
      if (!(await ports.deleteLicense(id))) throw new HumanResourcesError(GONE_NOVELTY);
    },

    /* --------------------------------- vacations -------------------------------- */

    async createVacation(employeeId: string, values: VacationValues): Promise<void> {
      await ports.insertVacation(employeeId, await prepareVacation(employeeId, values, null));
    },

    async updateVacation(id: string, values: VacationValues): Promise<void> {
      const current = await ports.findVacation(id);
      if (!current) throw new HumanResourcesError(GONE_NOVELTY);
      if (!(await ports.updateVacation(id, await prepareVacation(current.employeeId, values, id)))) throw new HumanResourcesError(GONE_NOVELTY);
    },

    async deleteVacation(id: string): Promise<void> {
      if (!(await ports.deleteVacation(id))) throw new HumanResourcesError(GONE_NOVELTY);
    },

    /* ------------------------------- entitlements ------------------------------- */

    /** Edits the entitlement of a past year; the current year is automatic. */
    async setEntitlement(employeeId: string, values: { year: number; days: number }): Promise<void> {
      await requireEmployee(employeeId);
      if (values.year === Number(deps.today().slice(0, 4))) {
        throw new HumanResourcesError("El derecho del año en curso es automático: usa «Recalcular derecho».");
      }
      await ports.upsertEntitlement(employeeId, values.year, values.days);
    },

    /** Computes the current year's entitlement and stores it, so it carries over once the year closes. Returns the days. */
    async recalcCurrentEntitlement(employeeId: string): Promise<number> {
      const span = await requireEmployee(employeeId);
      const today = deps.today();
      const year = Number(today.slice(0, 4));
      const [leaves, holidays] = await Promise.all([ports.listLeaves(employeeId), ports.loadHolidayDates()]);
      const result = recalcEntitlement({ employee: span, leaves, year, today, holidays });
      if (result.error) throw new HumanResourcesError(result.error);
      await ports.upsertEntitlement(employeeId, year, result.entitled);
      return result.entitled;
    },

    /* ------------------------------ payroll base days ----------------------------- */

    /** Overrides the base days of a quincena, or restores the automatic value when `baseDays` is null. */
    async setPayrollBase(employeeId: string, values: { periodKey: string; baseDays: number | null }): Promise<"saved" | "restored"> {
      await requireEmployee(employeeId);
      if (values.baseDays === null) {
        await ports.deletePayrollBase(employeeId, values.periodKey);
        return "restored";
      }
      await ports.upsertPayrollBase(employeeId, values.periodKey, values.baseDays);
      return "saved";
    },

    /* --------------------------------- holidays --------------------------------- */

    /** Loads the holidays of a year from the public service. If it cannot, nothing is written (no offline dates). Returns how many were saved. */
    async syncHolidays(year: number): Promise<number> {
      const rows = parseNagerHolidays(await deps.holidayFeed(year), year);
      await ports.upsertHolidays(rows);
      return rows.length;
    },
  };
}
