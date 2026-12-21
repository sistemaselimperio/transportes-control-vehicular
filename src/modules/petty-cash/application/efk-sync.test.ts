import { describe, expect, it, vi } from "vitest";
import type { EfkCandidate } from "../domain/efk-matching";
import { createEfkSync, isAutoLinkEnabled, type EfkPorts, type EfkRecord, type EfkRow } from "./efk-sync";

const TODAY = "2026-12-21";

const row = (over: Partial<EfkRow> = {}): EfkRow => ({
  number: "0000003659",
  date: "2026-12-19",
  nit: "74.439.231",
  value: 48_000,
  detail: "SKI-298 BARADA,CALIBRADA LLANTA SDL-959, NEUMATICO JSL-828",
  annulled: false,
  recordedAt: new Date("2026-12-21T11:18:57-05:00"),
  ...over,
});

const candidate = (id: number, value: number, plate: string): EfkCandidate => ({
  id,
  nit: "74439231",
  value,
  vehicleLabel: plate,
  efk: null,
  createdAt: new Date("2026-12-18T10:00:00-05:00"),
});

function ports(over: Partial<EfkPorts> = {}): EfkPorts {
  return {
    upsertEfks: vi.fn(async (records: EfkRecord[]) => records.map(() => ({ changed: true, autoLinkBlocked: false }))),
    listLinkedNumbers: vi.fn(async () => new Set<string>()),
    listCandidates: vi.fn(async () => [] as EfkCandidate[]),
    linkExpenses: vi.fn(async (_number: string, ids: number[]) => ids.length),
    unlinkSyscafe: vi.fn(async () => 0),
    ...over,
  };
}

describe("isAutoLinkEnabled", () => {
  it("is on by default and off only for 'off'", () => {
    expect(isAutoLinkEnabled(undefined)).toBe(true);
    expect(isAutoLinkEnabled("")).toBe(true);
    expect(isAutoLinkEnabled("on")).toBe(true);
    expect(isAutoLinkEnabled("off")).toBe(false);
    expect(isAutoLinkEnabled(" OFF ")).toBe(false);
  });
});

describe("syncEfks", () => {
  it("stores the EFK with its number without zeros, digits-only NIT and parsed plates", async () => {
    const p = ports();
    await createEfkSync(p).syncEfks([row()], { autoLink: true, today: TODAY });
    expect(p.upsertEfks).toHaveBeenCalledWith([
      expect.objectContaining({ number: "3659", nit: "74439231", value: 48_000, plates: ["SKI-298", "SDL-959", "JSL-828"], annulled: false }),
    ]);
  });

  it("links the expenses of an EFK that matches and counts them", async () => {
    const p = ports({
      listCandidates: vi.fn(async () => [candidate(1, 16_000, "SKI-298"), candidate(2, 20_000, "SDL-959"), candidate(3, 12_000, "JSL-828")]),
    });
    const result = await createEfkSync(p).syncEfks([row()], { autoLink: true, today: TODAY });
    expect(p.linkExpenses).toHaveBeenCalledWith("3659", [1, 2, 3]);
    expect(result).toEqual({ received: 1, upserted: 1, linked: 3, unlinked: 0 });
  });

  it("asks for the candidates of the EFK supplier within its window", async () => {
    const p = ports();
    await createEfkSync(p).syncEfks([row()], { autoLink: true, today: TODAY });
    const [nit, window] = vi.mocked(p.listCandidates).mock.calls[0];
    expect(nit).toBe("74439231");
    expect(window.to.toISOString()).toBe("2026-12-21T16:18:57.000Z");
  });

  it("stores but does not link when auto-link is off", async () => {
    const p = ports({ listCandidates: vi.fn(async () => [candidate(1, 48_000, "SKI-298")]) });
    const result = await createEfkSync(p).syncEfks([row({ detail: "SKI-298" })], { autoLink: false, today: TODAY });
    expect(p.listCandidates).not.toHaveBeenCalled();
    expect(p.linkExpenses).not.toHaveBeenCalled();
    expect(result).toEqual({ received: 1, upserted: 1, linked: 0, unlinked: 0 });
  });

  it("does not link an ambiguous EFK", async () => {
    const p = ports({ listCandidates: vi.fn(async () => [candidate(1, 48_000, "SKI-298"), candidate(2, 48_000, "SKI-298")]) });
    const result = await createEfkSync(p).syncEfks([row({ detail: "SKI-298" })], { autoLink: true, today: TODAY });
    expect(p.linkExpenses).not.toHaveBeenCalled();
    expect(result.linked).toBe(0);
  });

  it("skips an EFK that already has an expense", async () => {
    const p = ports({ listLinkedNumbers: vi.fn(async () => new Set(["3659"])) });
    await createEfkSync(p).syncEfks([row()], { autoLink: true, today: TODAY });
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("re-matches a linked EFK whose header changed in SysCafé (value edited)", async () => {
    const p = ports({
      listLinkedNumbers: vi.fn(async () => new Set(["3659"])),
      unlinkSyscafe: vi.fn(async () => 3),
      listCandidates: vi.fn(async () => [candidate(1, 41_000, "SKI-298"), candidate(2, 20_000, "SDL-959"), candidate(3, 12_000, "JSL-828")]),
    });
    const result = await createEfkSync(p).syncEfks([row({ value: 73_000 })], { autoLink: true, today: TODAY });
    expect(p.unlinkSyscafe).toHaveBeenCalledWith("3659");
    expect(p.linkExpenses).toHaveBeenCalledWith("3659", [1, 2, 3]);
    expect(result).toEqual({ received: 1, upserted: 1, linked: 3, unlinked: 3 });
  });

  it("leaves a linked EFK alone when its header did not change", async () => {
    const p = ports({
      upsertEfks: vi.fn(async (records: EfkRecord[]) => records.map(() => ({ changed: false, autoLinkBlocked: false }))),
      listLinkedNumbers: vi.fn(async () => new Set(["3659"])),
    });
    await createEfkSync(p).syncEfks([row()], { autoLink: true, today: TODAY });
    expect(p.unlinkSyscafe).not.toHaveBeenCalled();
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("keeps a changed EFK that a person assigned by hand (nothing SysCafé-linked to release)", async () => {
    const p = ports({ listLinkedNumbers: vi.fn(async () => new Set(["3659"])), unlinkSyscafe: vi.fn(async () => 0) });
    await createEfkSync(p).syncEfks([row({ value: 73_000 })], { autoLink: true, today: TODAY });
    expect(p.unlinkSyscafe).toHaveBeenCalledWith("3659");
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("skips an EFK a person unlinked", async () => {
    const p = ports({ upsertEfks: vi.fn(async (records: EfkRecord[]) => records.map(() => ({ changed: false, autoLinkBlocked: true }))) });
    await createEfkSync(p).syncEfks([row()], { autoLink: true, today: TODAY });
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("does not look for expenses of an EFK older than 45 days", async () => {
    const p = ports();
    await createEfkSync(p).syncEfks([row({ date: "2026-11-01" })], { autoLink: true, today: TODAY });
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("counts only the EFKs that changed as upserted", async () => {
    const p = ports({
      upsertEfks: vi.fn(async (records: EfkRecord[]) => records.map((r) => ({ changed: r.number === "3659", autoLinkBlocked: false }))),
    });
    const result = await createEfkSync(p).syncEfks([row(), row({ number: "0000003642" })], { autoLink: false, today: TODAY });
    expect(result).toEqual({ received: 2, upserted: 1, linked: 0, unlinked: 0 });
  });

  it("unlinks the SysCafé links of an annulled EFK and never links it", async () => {
    const p = ports({ unlinkSyscafe: vi.fn(async () => 2), listCandidates: vi.fn(async () => [candidate(1, 48_000, "SKI-298")]) });
    const result = await createEfkSync(p).syncEfks([row({ annulled: true, detail: "SKI-298" })], { autoLink: true, today: TODAY });
    expect(p.unlinkSyscafe).toHaveBeenCalledWith("3659");
    expect(p.listCandidates).not.toHaveBeenCalled();
    expect(result.unlinked).toBe(2);
  });

  it("keeps the last copy when a number comes twice", async () => {
    const p = ports();
    const result = await createEfkSync(p).syncEfks([row({ value: 1_000 }), row({ value: 48_000 })], { autoLink: false, today: TODAY });
    expect(vi.mocked(p.upsertEfks).mock.calls[0][0]).toHaveLength(1);
    expect(vi.mocked(p.upsertEfks).mock.calls[0][0][0].value).toBe(48_000);
    expect(result.received).toBe(2);
  });

  it("does not count a link the repository refused", async () => {
    const p = ports({
      listCandidates: vi.fn(async () => [candidate(1, 48_000, "SKI-298")]),
      linkExpenses: vi.fn(async () => 0),
    });
    const result = await createEfkSync(p).syncEfks([row({ detail: "SKI-298" })], { autoLink: true, today: TODAY });
    expect(result.linked).toBe(0);
  });

  it("links the second EFK against what the first one left", async () => {
    const taken: number[] = [];
    const all = [candidate(1, 48_000, "SKI-298"), candidate(2, 48_000, "SKI-298")];
    const p = ports({
      listCandidates: vi.fn(async () => all.filter((c) => !taken.includes(c.id))),
      linkExpenses: vi.fn(async (_n: string, ids: number[]) => {
        taken.push(...ids);
        return ids.length;
      }),
    });
    // Two EFKs for two equal expenses are each ambiguous alone: both stay in review.
    const result = await createEfkSync(p).syncEfks(
      [row({ detail: "SKI-298" }), row({ number: "0000003660", detail: "SKI-298" })],
      { autoLink: true, today: TODAY },
    );
    expect(result.linked).toBe(0);
  });
});
