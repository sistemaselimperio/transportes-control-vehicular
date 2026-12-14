import { describe, expect, it } from "vitest";
import { HumanResourcesError } from "../domain/employee";
import type { StoredLogo } from "../domain/company";
import type { HolidayRecord } from "../domain/novelty";
import { createSettingsCommands, type CompanyDetail, type LogoStorage, type SettingsPorts } from "./settings-commands";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const PDF = Buffer.from("%PDF-1.7 fake");
const NOW = new Date(1_790_000_000_000);

const company = (id: string, patch: Partial<CompanyDetail> = {}): CompanyDetail => ({ id, name: `Empresa ${id}`, nit: null, logoPath: null, logoName: null, ...patch });

const employer = { legalRepresentative: null, address: null, city: null };

interface World {
  companies: Map<string, CompanyDetail>;
  employeesOf: Map<string, number>;
  templatesOf: Map<string, number>;
  islero: StoredLogo | null;
  holidays: Map<string, HolidayRecord>;
  files: Map<string, Buffer>;
  removed: string[];
}

function setup(patch: Partial<World> = {}, options: { failSetLogo?: boolean; failRemove?: boolean } = {}) {
  const world: World = { companies: new Map(), employeesOf: new Map(), templatesOf: new Map(), islero: null, holidays: new Map(), files: new Map(), removed: [], ...patch };
  let counter = 0;
  const ports: SettingsPorts = {
    findCompany: async (id) => world.companies.get(id) ?? null,
    listCompanyNits: async () => [...world.companies.values()].map((c) => ({ id: c.id, nit: c.nit })),
    insertCompany: async (values) => {
      const id = `new-${++counter}`;
      world.companies.set(id, company(id, values));
      return { id };
    },
    updateCompany: async (id, values) => {
      const current = world.companies.get(id);
      if (!current) return false;
      world.companies.set(id, { ...current, ...values });
      return true;
    },
    setCompanyLogo: async (id, logo) => {
      if (options.failSetLogo) throw new Error("db down");
      const current = world.companies.get(id);
      if (!current) return false;
      world.companies.set(id, { ...current, logoPath: logo?.path ?? null, logoName: logo?.name ?? null });
      return true;
    },
    countCompanyEmployees: async (id) => world.employeesOf.get(id) ?? 0,
    countCompanyTemplates: async (id) => world.templatesOf.get(id) ?? 0,
    deleteCompany: async (id) => world.companies.delete(id),
    getIsleroLogo: async () => world.islero,
    setIsleroLogo: async (logo) => {
      world.islero = logo;
    },
    findHoliday: async (date) => world.holidays.get(date) ?? null,
    upsertLocalHoliday: async ({ date, name }) => {
      world.holidays.set(date, { date, name, year: Number(date.slice(0, 4)), source: "local" });
    },
    deleteHoliday: async (date) => world.holidays.delete(date),
  };
  const storage: LogoStorage = {
    put: async (path, data) => {
      world.files.set(path, data);
    },
    remove: async (paths) => {
      if (options.failRemove) throw new Error("storage down");
      world.removed.push(...paths);
      for (const p of paths) world.files.delete(p);
    },
  };
  return { world, commands: createSettingsCommands({ ports, storage, now: () => NOW }) };
}

describe("createCompany", () => {
  it("creates a company", async () => {
    const { world, commands } = setup();
    const { id } = await commands.createCompany({ name: "Nueva SAS", nit: "900123456-1", ...employer });
    expect(world.companies.get(id)).toMatchObject({ name: "Nueva SAS", nit: "900123456-1" });
  });

  it("refuses an NIT another company already has, however it is punctuated", async () => {
    const { commands } = setup({ companies: new Map([["a", company("a", { nit: "900.123.456-1" })]]) });
    await expect(commands.createCompany({ name: "Otra", nit: "900123456-1", ...employer })).rejects.toThrow(HumanResourcesError);
  });

  it("saves the employer data of the company", async () => {
    const { world, commands } = setup();
    const { id } = await commands.createCompany({ name: "Nueva SAS", nit: null, legalRepresentative: "ANA RUIZ", address: "CRA. 5 Nº 6-07", city: "Tunja" });
    expect(world.companies.get(id)).toMatchObject({ legalRepresentative: "ANA RUIZ", address: "CRA. 5 Nº 6-07", city: "Tunja" });
  });

  it("allows several companies without NIT", async () => {
    const { commands } = setup({ companies: new Map([["a", company("a")]]) });
    await expect(commands.createCompany({ name: "Otra", nit: null, ...employer })).resolves.toBeDefined();
  });
});

describe("updateCompany", () => {
  it("updates name and NIT", async () => {
    const { world, commands } = setup({ companies: new Map([["a", company("a")]]) });
    await commands.updateCompany("a", { name: "Renombrada", nit: "800111222-3", ...employer });
    expect(world.companies.get("a")).toMatchObject({ name: "Renombrada", nit: "800111222-3" });
  });

  it("changes the employer data", async () => {
    const { world, commands } = setup({ companies: new Map([["a", company("a")]]) });
    await commands.updateCompany("a", { name: "A", nit: null, legalRepresentative: "ANA RUIZ", address: null, city: "Tunja" });
    expect(world.companies.get("a")).toMatchObject({ legalRepresentative: "ANA RUIZ", address: null, city: "Tunja" });
  });

  it("lets a company keep its own NIT but not take another's", async () => {
    const { commands } = setup({ companies: new Map([["a", company("a", { nit: "900123456-1" })], ["b", company("b", { nit: "800111222-3" })]]) });
    await expect(commands.updateCompany("a", { name: "A", nit: "900123456-1", ...employer })).resolves.toBeUndefined();
    await expect(commands.updateCompany("a", { name: "A", nit: "800.111.222-3", ...employer })).rejects.toThrow(/NIT/);
  });

  it("says when the company is gone", async () => {
    const { commands } = setup();
    await expect(commands.updateCompany("zzz", { name: "A", nit: null, ...employer })).rejects.toThrow(/ya no existe/);
  });
});

describe("company logo", () => {
  const withCompany = (patch: Partial<CompanyDetail> = {}) => setup({ companies: new Map([["a", company("a", patch)]]) });

  it("stores the file by its real type, saves the row and returns the stored name", async () => {
    const { world, commands } = withCompany();
    await commands.setCompanyLogo("a", { name: "Mi logo.PNG", data: PNG });
    expect(world.files.get("rrhh/logos/a/1790000000000.png")).toEqual(PNG);
    expect(world.companies.get("a")).toMatchObject({ logoPath: "rrhh/logos/a/1790000000000.png", logoName: "Mi logo.PNG" });
  });

  it("removes the previous file after replacing", async () => {
    const { world, commands } = withCompany({ logoPath: "rrhh/logos/a/1.png", logoName: "old.png" });
    await commands.setCompanyLogo("a", { name: "new.pdf", data: PDF });
    expect(world.removed).toEqual(["rrhh/logos/a/1.png"]);
    expect(world.companies.get("a")?.logoPath).toMatch(/\.pdf$/);
  });

  it("does not fail the change when removing the old file fails", async () => {
    const { world, commands } = setup({ companies: new Map([["a", company("a", { logoPath: "rrhh/logos/a/1.png", logoName: "o" })]]) }, { failRemove: true });
    await expect(commands.setCompanyLogo("a", { name: "n.png", data: PNG })).resolves.toBeUndefined();
    expect(world.companies.get("a")?.logoPath).toBe("rrhh/logos/a/1790000000000.png");
  });

  it("refuses empty, oversized and non-PNG/JPG/PDF files without touching storage", async () => {
    const { world, commands } = withCompany();
    await expect(commands.setCompanyLogo("a", { name: "x.png", data: Buffer.alloc(0) })).rejects.toThrow(/vacío/);
    await expect(commands.setCompanyLogo("a", { name: "x.png", data: Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]) })).rejects.toThrow(/4 MB/);
    await expect(commands.setCompanyLogo("a", { name: "x.png", data: Buffer.from("<svg/>") })).rejects.toThrow(/PNG, JPG o PDF/);
    expect(world.files.size).toBe(0);
  });

  it("refuses an unknown company before storing", async () => {
    const { world, commands } = setup();
    await expect(commands.setCompanyLogo("zzz", { name: "x.png", data: PNG })).rejects.toThrow(/ya no existe/);
    expect(world.files.size).toBe(0);
  });

  it("deletes the new file when saving the row fails, and keeps the old logo", async () => {
    const { world, commands } = setup({ companies: new Map([["a", company("a", { logoPath: "rrhh/logos/a/1.png", logoName: "o" })]]) }, { failSetLogo: true });
    await expect(commands.setCompanyLogo("a", { name: "n.png", data: PNG })).rejects.toThrow("db down");
    expect(world.removed).toEqual(["rrhh/logos/a/1790000000000.png"]);
  });

  it("removes the logo: row first, then file; a company without logo is a no-op", async () => {
    const { world, commands } = withCompany({ logoPath: "rrhh/logos/a/1.png", logoName: "o" });
    await commands.removeCompanyLogo("a");
    expect(world.companies.get("a")).toMatchObject({ logoPath: null, logoName: null });
    expect(world.removed).toEqual(["rrhh/logos/a/1.png"]);
    await commands.removeCompanyLogo("a");
    expect(world.removed).toHaveLength(1);
  });
});

describe("deleteCompany", () => {
  it("deletes a company with no employees and removes its logo file", async () => {
    const { world, commands } = setup({ companies: new Map([["a", company("a", { logoPath: "rrhh/logos/a/1.png", logoName: "o" })]]) });
    await commands.deleteCompany("a");
    expect(world.companies.has("a")).toBe(false);
    expect(world.removed).toEqual(["rrhh/logos/a/1.png"]);
  });

  it("refuses while employees belong to it (they would be left without company)", async () => {
    const { world, commands } = setup({ companies: new Map([["a", company("a")]]), employeesOf: new Map([["a", 3]]) });
    await expect(commands.deleteCompany("a")).rejects.toThrow(/3 empleados/);
    expect(world.companies.has("a")).toBe(true);
  });

  it("refuses while document templates belong to the company, because the database would silently make them global", async () => {
    const { world, commands } = setup({ companies: new Map([["a", company("a")]]), templatesOf: new Map([["a", 2]]) });
    await expect(commands.deleteCompany("a")).rejects.toThrow(/2 documentos base/);
    expect(world.companies.has("a")).toBe(true);
  });

  it("names the one template in the singular", async () => {
    const { commands } = setup({ companies: new Map([["a", company("a")]]), templatesOf: new Map([["a", 1]]) });
    await expect(commands.deleteCompany("a")).rejects.toThrow(/1 documento base pertenece/);
  });

  it("says when the company is gone", async () => {
    const { commands } = setup();
    await expect(commands.deleteCompany("zzz")).rejects.toThrow(/ya no existe/);
  });
});

describe("islero logo", () => {
  it("stores, replaces and removes the single islero logo", async () => {
    const { world, commands } = setup();
    await commands.setIsleroLogo({ name: "islero.png", data: PNG });
    expect(world.islero).toEqual({ path: "rrhh/logos/isleros/1790000000000.png", name: "islero.png" });
    await commands.setIsleroLogo({ name: "otro.pdf", data: PDF });
    expect(world.removed).toEqual(["rrhh/logos/isleros/1790000000000.png"]);
    await commands.removeIsleroLogo();
    expect(world.islero).toBeNull();
  });

  it("refuses a file that is not PNG, JPG or PDF", async () => {
    const { world, commands } = setup();
    await expect(commands.setIsleroLogo({ name: "x.gif", data: Buffer.from("GIF89a") })).rejects.toThrow(HumanResourcesError);
    expect(world.islero).toBeNull();
  });
});

describe("local holidays", () => {
  const api: HolidayRecord = { date: "2026-12-25", name: "Navidad", year: 2026, source: "api" };

  it("adds a local holiday", async () => {
    const { world, commands } = setup();
    await commands.addLocalHoliday({ date: "2026-12-30", name: "Fiestas" });
    expect(world.holidays.get("2026-12-30")).toMatchObject({ source: "local", year: 2026, name: "Fiestas" });
  });

  it("renames an existing local holiday", async () => {
    const { world, commands } = setup({ holidays: new Map([["2026-12-30", { date: "2026-12-30", name: "Vieja", year: 2026, source: "local" }]]) });
    await commands.addLocalHoliday({ date: "2026-12-30", name: "Nueva" });
    expect(world.holidays.get("2026-12-30")?.name).toBe("Nueva");
  });

  it("does not overwrite an official holiday", async () => {
    const { commands } = setup({ holidays: new Map([[api.date, api]]) });
    await expect(commands.addLocalHoliday({ date: api.date, name: "X" })).rejects.toThrow(/ya es festivo/);
  });

  it("deletes only local holidays", async () => {
    const { world, commands } = setup({ holidays: new Map([[api.date, api], ["2026-12-30", { date: "2026-12-30", name: "F", year: 2026, source: "local" }]]) });
    await expect(commands.deleteLocalHoliday(api.date)).rejects.toThrow(/locales/);
    await commands.deleteLocalHoliday("2026-12-30");
    expect([...world.holidays.keys()]).toEqual([api.date]);
    await expect(commands.deleteLocalHoliday("2026-12-30")).rejects.toThrow(/ya no existe/);
  });
});
