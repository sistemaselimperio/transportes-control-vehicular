import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIRST_PUBLICATION, SEARCH_SPAN, syncRestrictions, type RestrictionSyncPorts } from "./cargo-restriction-sync";

const TODAY = "2026-12-31";
const SCHEDULE = { rows: [{ day: "VIERNES", date: "01 de enero de 2027", schedule: "10:00 a 21:00 horas" }], roads: ["A - B"], exemptRoads: [] };
const EMPTY = { rows: [], roads: [], exemptRoads: [] };

function site(pages: Record<number, { slug: string; raw?: typeof SCHEDULE | typeof EMPTY }>, over: Partial<RestrictionSyncPorts> = {}) {
  const url = (id: number) => `https://x/${id}`;
  const ports = {
    find: vi.fn(async (id: number) => (pages[id] ? { id, url: url(id), slug: pages[id].slug } : null)),
    read: vi.fn(async (address: string) => pages[Number(address.split("/").pop())]?.raw ?? EMPTY),
    claim: vi.fn(async (): Promise<number | null> => 100),
    current: vi.fn(async () => [] as { id: number; url: string }[]),
    save: vi.fn(async () => {}),
    finish: vi.fn(async () => {}),
    ...over,
  };
  return ports;
}

describe("syncRestrictions", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("saves a new bulletin and remembers how far the site goes", async () => {
    const ports = site({ 105: { slug: "boletin-estrategico-x", raw: SCHEDULE }, 110: { slug: "otra-noticia" } });
    expect(await syncRestrictions(ports, TODAY)).toEqual({ lastPublication: 110, saved: [105], toReview: [], failures: 0 });
    expect(ports.save).toHaveBeenCalledWith(expect.objectContaining({ id: 105, url: "https://x/105", problems: [] }));
    expect(ports.read).toHaveBeenCalledTimes(1);
    expect(ports.finish).toHaveBeenCalledWith({ lastPublication: 110, ok: true });
  });

  it("does nothing when the day was already read", async () => {
    const ports = site({ 105: { slug: "boletin-estrategico-x", raw: SCHEDULE } }, { claim: async () => null });
    expect(await syncRestrictions(ports, TODAY)).toBeNull();
    expect(ports.find).not.toHaveBeenCalled();
    expect(ports.finish).not.toHaveBeenCalled();
  });

  it("also looks back, for numbers published late", async () => {
    const ports = site({ [100 - SEARCH_SPAN]: { slug: "boletin-estrategico-x", raw: SCHEDULE } });
    expect((await syncRestrictions(ports, TODAY))?.saved).toEqual([100 - SEARCH_SPAN]);
  });

  it("starts near the current bulletin the first time", async () => {
    const ports = site({}, { claim: async (first) => first });
    await syncRestrictions(ports, TODAY);
    expect(ports.find).toHaveBeenCalledWith(FIRST_PUBLICATION + SEARCH_SPAN);
    // The bulletin in force when this was built.
    expect(ports.find).toHaveBeenCalledWith(12_452);
  });

  it("reads the current bulletins again, once each", async () => {
    const ports = site({ 7: { slug: "", raw: SCHEDULE }, 99: { slug: "boletin-estrategico-x", raw: SCHEDULE } }, { current: async () => [{ id: 7, url: "https://x/7" }, { id: 99, url: "https://x/99" }] });
    expect((await syncRestrictions(ports, TODAY))?.saved.sort()).toEqual([7, 99]);
    expect(ports.read).toHaveBeenCalledTimes(2);
  });

  it("ignores a press release without a schedule but reports a bulletin without one", async () => {
    const ports = site({ 101: { slug: "mintransporte-informa-restricciones" }, 102: { slug: "boletin-estrategico-x" } });
    expect(await syncRestrictions(ports, TODAY)).toMatchObject({ saved: [102], toReview: [102] });
  });

  it("stores what it can when part of the site fails, and says it was not a clean reading", async () => {
    const good = site({ 105: { slug: "boletin-estrategico-x", raw: SCHEDULE } });
    const ports = { ...good, find: async (id: number) => (id === 103 ? Promise.reject(new Error("timeout")) : good.find(id)) };
    expect(await syncRestrictions(ports, TODAY)).toMatchObject({ saved: [105], failures: 1 });
    expect(ports.finish).toHaveBeenCalledWith({ lastPublication: 105, ok: false });
  });
});
