import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import type { PublicPunto, StoredPoint } from "../domain/company-point";
import { TurnError, type TurnActor } from "../domain/turn-rules";
import { createCompanyPointCommands, type CompanyPointPorts, type PointInfo } from "./company-point-commands";

const admin: TurnActor = { userId: "admin", canAdmin: true, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };
const yohana: TurnActor = { userId: "yohana", canAdmin: false, canEnturn: true, requiresClientLocation: false, requiresCompanyPoint: true };
const enturner: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true, requiresClientLocation: false, requiresCompanyPoint: false };

const CUB = "11111111-1111-4111-8111-111111111111";
const ZIP = "22222222-2222-4222-8222-222222222222";
const SHORT = "https://maps.app.goo.gl/abc";
const LONG = "https://www.google.com/maps/@5.5353,-73.3678,17z";

const emptyInfo: PointInfo = { address: null, mapsUrl: null, latitude: null, longitude: null };
const info = (over: Partial<PointInfo> = {}): PointInfo => ({ ...emptyInfo, ...over });

const publics: PublicPunto[] = [
  { id: CUB, nombre: "CUB — Cucaita", codigo: "CUB", esInterna: false },
  { id: ZIP, nombre: "ZIP — Zipaquirá", codigo: "zip", esInterna: true },
];

interface Seed {
  stored?: StoredPoint[];
  uses?: Record<number, number>;
  expand?: (url: string) => string | null;
}

function fakePorts(seed: Seed = {}) {
  const stored = [...(seed.stored ?? [])];
  const calls = {
    inserted: [] as Array<Record<string, unknown>>,
    linked: [] as Array<Record<string, unknown>>,
    updated: [] as Array<{ id: number; values: Record<string, unknown> }>,
    deleted: [] as number[],
  };
  const ports: CompanyPointPorts = {
    listPublicPuntos: async () => publics,
    listStoredPoints: async () => stored,
    findPoint: async (id) => stored.find((p) => p.id === id) ?? null,
    findPointIdByCode: async (code, exceptId) => stored.find((p) => p.code === code && p.id !== exceptId)?.id ?? null,
    insertOwnPoint: async (values) => void calls.inserted.push({ ...values }),
    saveLinkedInfo: async (puntoId, code, values, createdBy) => void calls.linked.push({ puntoId, code, ...values, createdBy }),
    updatePoint: async (id, values) => {
      calls.updated.push({ id, values: { ...values } });
      return stored.some((p) => p.id === id);
    },
    countTurnsUsing: async (id) => seed.uses?.[id] ?? 0,
    deletePoint: async (id) => {
      calls.deleted.push(id);
      return stored.some((p) => p.id === id);
    },
    expandMapsLink: async (url) => (seed.expand ? seed.expand(url) : null),
  };
  return { ports, calls };
}

const own = (id: number, code: string, name: string, over: Partial<StoredPoint> = {}): StoredPoint => ({
  id,
  puntoId: null,
  code,
  name,
  address: null,
  mapsUrl: null,
  latitude: null,
  longitude: null,
  ...over,
});

describe("company point commands: access", () => {
  it("lets whoever administers the turns or requires a point read and write", async () => {
    const { ports } = fakePorts();
    for (const actor of [admin, yohana]) {
      const commands = createCompanyPointCommands(ports);
      await expect(commands.list(actor)).resolves.toBeDefined();
    }
  });
  it("refuses everybody else", async () => {
    const { ports, calls } = fakePorts({ stored: [own(1, "ALM", "Almacén")] });
    const commands = createCompanyPointCommands(ports);
    await expect(commands.list(enturner)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.createOwn(enturner, { code: "BOD", name: "Bodega", ...info() })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.updateInfo(enturner, { id: 1 }, info())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commands.remove(enturner, 1)).rejects.toBeInstanceOf(ForbiddenError);
    expect(calls.inserted).toHaveLength(0);
  });
});

describe("list", () => {
  it("merges the public puntos with the stored info and the own points", async () => {
    const { ports } = fakePorts({
      stored: [{ id: 7, puntoId: CUB, code: "CUB", name: null, address: "Km 3", mapsUrl: null, latitude: null, longitude: null }, own(9, "ALM", "Almacén")],
    });
    const rows = await createCompanyPointCommands(ports).list(admin);
    expect(rows.map((r) => [r.label, r.address, r.own])).toEqual([
      ["ALM — Almacén", null, true],
      ["CUB — Cucaita", "Km 3", false],
      ["ZIP — Zipaquirá", null, false],
    ]);
  });
});

describe("createOwn", () => {
  it("creates an own point with its code, name and info, recording who created it", async () => {
    const { ports, calls } = fakePorts();
    await createCompanyPointCommands(ports).createOwn(yohana, { code: "BOD", name: "Bodega norte", ...info({ address: "Calle 1", mapsUrl: LONG, latitude: 5.5353, longitude: -73.3678 }) });
    expect(calls.inserted).toEqual([{ code: "BOD", name: "Bodega norte", address: "Calle 1", mapsUrl: LONG, latitude: 5.5353, longitude: -73.3678, createdBy: "yohana" }]);
  });
  it("refuses a code that another point already uses, own or public, ignoring case", async () => {
    const { ports, calls } = fakePorts({ stored: [own(1, "ALM", "Almacén")] });
    const commands = createCompanyPointCommands(ports);
    await expect(commands.createOwn(admin, { code: "ALM", name: "Otro", ...info() })).rejects.toThrow("Ya existe un punto con el código ALM.");
    await expect(commands.createOwn(admin, { code: "CUB", name: "Otro", ...info() })).rejects.toThrow("Ya existe un punto con el código CUB.");
    await expect(commands.createOwn(admin, { code: "ZIP", name: "Otro", ...info() })).rejects.toThrow("Ya existe un punto con el código ZIP.");
    expect(calls.inserted).toHaveLength(0);
  });
  it("reads the coordinates of a short link from the link it expands to", async () => {
    const { ports, calls } = fakePorts({ expand: () => LONG });
    await createCompanyPointCommands(ports).createOwn(admin, { code: "BOD", name: "Bodega", ...info({ mapsUrl: SHORT }) });
    expect(calls.inserted[0]).toMatchObject({ mapsUrl: SHORT, latitude: 5.5353, longitude: -73.3678 });
  });
  it("keeps a short link that cannot be expanded, without coordinates", async () => {
    const { ports, calls } = fakePorts({ expand: () => null });
    await createCompanyPointCommands(ports).createOwn(admin, { code: "BOD", name: "Bodega", ...info({ mapsUrl: SHORT }) });
    expect(calls.inserted[0]).toMatchObject({ mapsUrl: SHORT, latitude: null, longitude: null });
  });
});

describe("updateInfo", () => {
  it("creates the row of a public punto the first time it gets info, copying its code", async () => {
    const { ports, calls } = fakePorts();
    await createCompanyPointCommands(ports).updateInfo(admin, { puntoId: CUB }, info({ address: "Km 3 vía Cucaita" }));
    expect(calls.linked).toEqual([{ puntoId: CUB, code: "CUB", address: "Km 3 vía Cucaita", mapsUrl: null, latitude: null, longitude: null, createdBy: "admin" }]);
    expect(calls.updated).toHaveLength(0);
  });
  it("normalizes the copied code (upper case)", async () => {
    const { ports, calls } = fakePorts();
    await createCompanyPointCommands(ports).updateInfo(admin, { puntoId: ZIP }, info({ address: "Calle 5" }));
    expect(calls.linked[0]).toMatchObject({ puntoId: ZIP, code: "ZIP" });
  });
  it("does not copy a code another row already holds", async () => {
    const { ports, calls } = fakePorts({ stored: [own(3, "CUB", "Intruso")] });
    await createCompanyPointCommands(ports).updateInfo(admin, { puntoId: CUB }, info({ address: "Km 3" }));
    expect(calls.linked[0]).toMatchObject({ puntoId: CUB, code: null });
  });
  it("refuses a public punto that is not active (any more)", async () => {
    const { ports } = fakePorts();
    await expect(createCompanyPointCommands(ports).updateInfo(admin, { puntoId: "33333333-3333-4333-8333-333333333333" }, info({ address: "x" }))).rejects.toThrow("El punto ya no existe.");
  });
  it("updates the address and link of an own point, and its name", async () => {
    const { ports, calls } = fakePorts({ stored: [own(5, "ALM", "Almacén")] });
    await createCompanyPointCommands(ports).updateInfo(yohana, { id: 5 }, info({ address: "Calle 9", mapsUrl: LONG, latitude: 5.5353, longitude: -73.3678 }), "Almacén central");
    expect(calls.updated).toEqual([{ id: 5, values: { name: "Almacén central", address: "Calle 9", mapsUrl: LONG, latitude: 5.5353, longitude: -73.3678 } }]);
  });
  it("does not rename a linked point: the other app names it", async () => {
    const { ports, calls } = fakePorts({ stored: [{ id: 7, puntoId: CUB, code: "CUB", name: null, address: null, mapsUrl: null, latitude: null, longitude: null }] });
    await createCompanyPointCommands(ports).updateInfo(admin, { id: 7 }, info({ address: "Km 3" }), "Nombre nuevo");
    expect(calls.updated[0].values).not.toHaveProperty("name");
  });
  it("clears the info with blank values", async () => {
    const { ports, calls } = fakePorts({ stored: [own(5, "ALM", "Almacén", { address: "Calle 9" })] });
    await createCompanyPointCommands(ports).updateInfo(admin, { id: 5 }, info());
    expect(calls.updated[0].values).toMatchObject({ address: null, mapsUrl: null, latitude: null, longitude: null });
  });
  it("fails on a point that does not exist", async () => {
    const { ports } = fakePorts();
    await expect(createCompanyPointCommands(ports).updateInfo(admin, { id: 99 }, info())).rejects.toBeInstanceOf(TurnError);
  });
});

describe("remove", () => {
  it("deletes an own point that no stop uses", async () => {
    const { ports, calls } = fakePorts({ stored: [own(5, "ALM", "Almacén")] });
    await createCompanyPointCommands(ports).remove(admin, 5);
    expect(calls.deleted).toEqual([5]);
  });
  it("refuses while requests use it, saying how many", async () => {
    const { ports, calls } = fakePorts({ stored: [own(5, "ALM", "Almacén")], uses: { 5: 3 } });
    await expect(createCompanyPointCommands(ports).remove(admin, 5)).rejects.toThrow("El punto tiene 3 enturnamientos; no se puede borrar.");
    expect(calls.deleted).toHaveLength(0);
  });
  it("uses the singular for one request", async () => {
    const { ports } = fakePorts({ stored: [own(5, "ALM", "Almacén")], uses: { 5: 1 } });
    await expect(createCompanyPointCommands(ports).remove(admin, 5)).rejects.toThrow("El punto tiene 1 enturnamiento; no se puede borrar.");
  });
  it("never deletes a public point, only its info can be cleared", async () => {
    const { ports, calls } = fakePorts({ stored: [{ id: 7, puntoId: CUB, code: "CUB", name: null, address: "Km 3", mapsUrl: null, latitude: null, longitude: null }] });
    await expect(createCompanyPointCommands(ports).remove(admin, 7)).rejects.toThrow(/no se puede borrar/);
    expect(calls.deleted).toHaveLength(0);
  });
  it("fails on a point that does not exist", async () => {
    const { ports } = fakePorts();
    await expect(createCompanyPointCommands(ports).remove(admin, 99)).rejects.toBeInstanceOf(TurnError);
  });
});
