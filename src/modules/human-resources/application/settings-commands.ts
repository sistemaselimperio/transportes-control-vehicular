/**
 * Commands of the HR settings: companies (name, NIT, logo), the islero logo and the local holidays.
 * The rules live in the domain and the schemas; this layer talks to the ports and turns a refusal into
 * a `HumanResourcesError`. Every command runs after its action has checked `requireHumanResources()`.
 * (The holidays loaded from the public service are synced by the novelty commands.)
 */
import { HumanResourcesError } from "../domain/employee";
import { companyLogoPath, isleroLogoPath, MAX_LOGO_BYTES, nitKey, sniffLogo, type StoredLogo } from "../domain/company";
import type { HolidayRecord } from "../domain/novelty";
import type { CompanyValues, LocalHolidayValues } from "./settings-schemas";

export interface CompanyDetail {
  id: string;
  name: string;
  nit: string | null;
  logoPath: string | null;
  logoName: string | null;
}

export interface SettingsPorts {
  findCompany(id: string): Promise<CompanyDetail | null>;
  /** The NIT of every company, to keep them unique. */
  listCompanyNits(): Promise<Array<{ id: string; nit: string | null }>>;
  insertCompany(values: CompanyValues): Promise<{ id: string }>;
  /** False when the company does not exist. */
  updateCompany(id: string, values: CompanyValues): Promise<boolean>;
  /** Saves or clears the logo of a company; false when it does not exist. */
  setCompanyLogo(id: string, logo: StoredLogo | null): Promise<boolean>;
  countCompanyEmployees(id: string): Promise<number>;
  /** Document templates tied to the company. */
  countCompanyTemplates(id: string): Promise<number>;
  deleteCompany(id: string): Promise<boolean>;
  getIsleroLogo(): Promise<StoredLogo | null>;
  setIsleroLogo(logo: StoredLogo | null): Promise<void>;
  findHoliday(date: string): Promise<HolidayRecord | null>;
  /** Creates the holiday with source "local" or renames it. */
  upsertLocalHoliday(values: LocalHolidayValues): Promise<void>;
  /** False when there was none. */
  deleteHoliday(date: string): Promise<boolean>;
}

/** The bytes of logos; the paths are chosen by the commands. */
export interface LogoStorage {
  put(path: string, data: Buffer, mimeType: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
}

/** A logo as it arrives from a form. */
export interface LogoUpload {
  name: string;
  data: Buffer;
}

export interface SettingsDeps {
  ports: SettingsPorts;
  storage: LogoStorage;
  now(): Date;
}

const GONE_COMPANY = "La empresa ya no existe.";

export function createSettingsCommands(deps: SettingsDeps) {
  const { ports, storage } = deps;

  /** Removing a file is housekeeping: a failure must not undo or hide the change that already happened. */
  async function removeQuietly(path: string | null | undefined): Promise<void> {
    if (!path) return;
    try {
      await storage.remove([path]);
    } catch (error) {
      console.error("logo cleanup failed", error);
    }
  }

  async function assertNitFree(nit: string | null, exceptId: string | null): Promise<void> {
    if (nit === null) return;
    const key = nitKey(nit);
    const taken = (await ports.listCompanyNits()).some((c) => c.id !== exceptId && c.nit !== null && nitKey(c.nit) === key);
    if (taken) throw new HumanResourcesError("Ya existe una empresa con ese NIT.");
  }

  /** Checks the bytes of an upload and stores them under `pathFor(extension)`. */
  async function storeLogo(file: LogoUpload, pathFor: (ext: "png" | "jpg" | "pdf") => string): Promise<string> {
    if (file.data.length === 0) throw new HumanResourcesError("El logo está vacío.");
    if (file.data.length > MAX_LOGO_BYTES) throw new HumanResourcesError("El logo supera el límite de 4 MB.");
    const kind = sniffLogo(file.data);
    if (!kind) throw new HumanResourcesError("El logo debe ser PNG, JPG o PDF.");
    const path = pathFor(kind.ext);
    await storage.put(path, file.data, kind.mimeType);
    return path;
  }

  return {
    /* -------------------------------- companies -------------------------------- */

    async createCompany(values: CompanyValues): Promise<{ id: string }> {
      await assertNitFree(values.nit, null);
      return ports.insertCompany(values);
    },

    async updateCompany(id: string, values: CompanyValues): Promise<void> {
      await assertNitFree(values.nit, id);
      if (!(await ports.updateCompany(id, values))) throw new HumanResourcesError(GONE_COMPANY);
    },

    /**
     * Deletes a company. The legacy app had no way to; here it is refused while employees or document templates
     * belong to it, because the database would silently leave the employees without company (and without their
     * documents' logo) and turn the templates into templates of every company.
     */
    async deleteCompany(id: string): Promise<void> {
      const company = await ports.findCompany(id);
      if (!company) throw new HumanResourcesError(GONE_COMPANY);
      const employees = await ports.countCompanyEmployees(id);
      if (employees > 0) {
        throw new HumanResourcesError(
          `No se puede eliminar: ${employees === 1 ? "1 empleado pertenece" : `${employees} empleados pertenecen`} a esta empresa. Cámbialos de empresa primero.`,
        );
      }
      const templates = await ports.countCompanyTemplates(id);
      if (templates > 0) {
        throw new HumanResourcesError(
          `No se puede eliminar: ${templates === 1 ? "1 documento base pertenece" : `${templates} documentos base pertenecen`} a esta empresa. Cámbialos de empresa o elimínalos primero.`,
        );
      }
      if (!(await ports.deleteCompany(id))) throw new HumanResourcesError(GONE_COMPANY);
      await removeQuietly(company.logoPath);
    },

    async setCompanyLogo(id: string, file: LogoUpload): Promise<void> {
      const company = await ports.findCompany(id);
      if (!company) throw new HumanResourcesError(GONE_COMPANY);
      const path = await storeLogo(file, (ext) => companyLogoPath(id, ext, deps.now()));
      try {
        if (!(await ports.setCompanyLogo(id, { path, name: file.name }))) throw new HumanResourcesError(GONE_COMPANY);
      } catch (error) {
        // The new file never became the company's logo: do not leave it orphaned.
        await removeQuietly(path);
        throw error;
      }
      await removeQuietly(company.logoPath);
    },

    async removeCompanyLogo(id: string): Promise<void> {
      const company = await ports.findCompany(id);
      if (!company) throw new HumanResourcesError(GONE_COMPANY);
      if (!company.logoPath) return;
      if (!(await ports.setCompanyLogo(id, null))) throw new HumanResourcesError(GONE_COMPANY);
      await removeQuietly(company.logoPath);
    },

    /* ------------------------------- islero logo ------------------------------- */

    async setIsleroLogo(file: LogoUpload): Promise<void> {
      const current = await ports.getIsleroLogo();
      const path = await storeLogo(file, (ext) => isleroLogoPath(ext, deps.now()));
      try {
        await ports.setIsleroLogo({ path, name: file.name });
      } catch (error) {
        await removeQuietly(path);
        throw error;
      }
      await removeQuietly(current?.path);
    },

    async removeIsleroLogo(): Promise<void> {
      const current = await ports.getIsleroLogo();
      if (!current) return;
      await ports.setIsleroLogo(null);
      await removeQuietly(current.path);
    },

    /* ------------------------------ local holidays ----------------------------- */

    /** Adds a municipal holiday, or renames an existing local one. An official holiday is never overwritten. */
    async addLocalHoliday(values: LocalHolidayValues): Promise<void> {
      const existing = await ports.findHoliday(values.date);
      if (existing && existing.source !== "local") throw new HumanResourcesError("Esa fecha ya es festivo oficial.");
      await ports.upsertLocalHoliday(values);
    },

    /** Only the local holidays can be removed; the official ones come from the public service. */
    async deleteLocalHoliday(date: string): Promise<void> {
      const existing = await ports.findHoliday(date);
      if (!existing) throw new HumanResourcesError("El festivo ya no existe.");
      if (existing.source !== "local") throw new HumanResourcesError("Solo se pueden eliminar los festivos locales.");
      if (!(await ports.deleteHoliday(date))) throw new HumanResourcesError("El festivo ya no existe.");
    },
  };
}
