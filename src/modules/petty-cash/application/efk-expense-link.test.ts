import { describe, expect, it, vi } from "vitest";
import type { EfkCandidate } from "../domain/efk-matching";
import {
  createEfkExpenseLink,
  linkPendingEfksSafely,
  type EfkExpenseLinkPorts,
  type ExpenseForEfkLink,
} from "./efk-expense-link";
import type { EfkRecord } from "./efk-sync";

const TODAY = "2026-12-22";
const OPTIONS = { autoLink: true, today: TODAY } as const;

const expense = (over: Partial<ExpenseForEfkLink> = {}): ExpenseForEfkLink => ({
  id: 301,
  nit: "74439231",
  value: 48_000,
  efk: null,
  createdAt: new Date("2026-12-21T07:00:00-05:00"),
  ...over,
});

const efk = (over: Partial<EfkRecord> = {}): EfkRecord => ({
  number: "3662",
  date: "2026-12-21",
  nit: "74439231",
  value: 48_000,
  detail: "SKI-298",
  plates: ["SKI-298"],
  annulled: false,
  recordedAt: new Date("2026-12-21T07:59:00-05:00"),
  ...over,
});

const candidate = (over: Partial<EfkCandidate> = {}): EfkCandidate => ({
  id: 301,
  nit: "74439231",
  value: 48_000,
  vehicleLabel: "SKI-298",
  efk: null,
  // Registered before the EFK was recorded, as the window requires.
  createdAt: new Date("2026-12-21T07:00:00-05:00"),
  ...over,
});

function ports(over: Partial<EfkExpenseLinkPorts> = {}): EfkExpenseLinkPorts {
  return {
    findExpenseForEfkLink: vi.fn(async () => expense()),
    listPendingEfks: vi.fn(async () => [efk()]),
    listCandidates: vi.fn(async () => [candidate()]),
    linkExpenses: vi.fn(async (_number: string, ids: number[]) => ids.length),
    ...over,
  };
}

describe("linkPendingEfksForExpense", () => {
  it("links the pending EFK that matches the saved expense", async () => {
    const p = ports();
    const result = await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.linkExpenses).toHaveBeenCalledWith("3662", [301]);
    expect(result).toEqual({ linked: 1 });
  });

  it("asks the pending EFKs of the expense NIT and the candidates within the EFK window", async () => {
    const p = ports();
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listPendingEfks).toHaveBeenCalledWith("74439231", "2026-11-07");
    const [nit, window] = vi.mocked(p.listCandidates).mock.calls[0];
    expect(nit).toBe("74439231");
    expect(window.to.toISOString()).toBe("2026-12-21T12:59:00.000Z");
  });

  it("does nothing when the kill switch is off", async () => {
    const p = ports();
    const result = await createEfkExpenseLink(p).linkPendingEfksForExpense(301, { ...OPTIONS, autoLink: false });
    expect(p.findExpenseForEfkLink).not.toHaveBeenCalled();
    expect(p.linkExpenses).not.toHaveBeenCalled();
    expect(result).toEqual({ linked: 0 });
  });

  it("does nothing when the expense does not exist", async () => {
    const p = ports({ findExpenseForEfkLink: vi.fn(async () => null) });
    expect(await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS)).toEqual({ linked: 0 });
    expect(p.listPendingEfks).not.toHaveBeenCalled();
  });

  it("does nothing when the expense already has an EFK", async () => {
    const p = ports({ findExpenseForEfkLink: vi.fn(async () => expense({ efk: "3000" })) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listPendingEfks).not.toHaveBeenCalled();
    expect(p.linkExpenses).not.toHaveBeenCalled();
  });

  it.each([
    ["no NIT", { nit: null }],
    ["an empty NIT", { nit: "" }],
    ["no value", { value: null }],
  ])("does nothing when the expense has %s", async (_label, over) => {
    const p = ports({ findExpenseForEfkLink: vi.fn(async () => expense(over)) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listPendingEfks).not.toHaveBeenCalled();
    expect(p.linkExpenses).not.toHaveBeenCalled();
  });

  it("does not link when the expense is ambiguous with another one", async () => {
    const p = ports({ listCandidates: vi.fn(async () => [candidate(), candidate({ id: 302 })]) });
    const result = await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.linkExpenses).not.toHaveBeenCalled();
    expect(result).toEqual({ linked: 0 });
  });

  it("does not link when no set of expenses adds up to the EFK value", async () => {
    const p = ports({ listCandidates: vi.fn(async () => [candidate({ value: 47_000 })]) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.linkExpenses).not.toHaveBeenCalled();
  });

  it("does not link when the repository refuses the link", async () => {
    const p = ports({ linkExpenses: vi.fn(async () => 0) });
    expect(await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS)).toEqual({ linked: 0 });
  });

  it("stops after the first EFK that gives the expense its link", async () => {
    const p = ports({
      listPendingEfks: vi.fn(async () => [efk({ number: "3660" }), efk({ number: "3662" })]),
    });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.linkExpenses).toHaveBeenCalledTimes(1);
    expect(p.linkExpenses).toHaveBeenCalledWith("3660", [301]);
  });

  it("goes on to the next EFK when one does not match", async () => {
    const p = ports({
      listPendingEfks: vi.fn(async () => [efk({ number: "3660", value: 1_000 }), efk({ number: "3662" })]),
    });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.linkExpenses).toHaveBeenCalledTimes(1);
    expect(p.linkExpenses).toHaveBeenCalledWith("3662", [301]);
  });

  it("goes on after an EFK that linked other expenses but not this one", async () => {
    const p = ports({
      listPendingEfks: vi.fn(async () => [efk({ number: "3660", plates: ["ABC-123"], value: 5_000 }), efk({ number: "3662" })]),
      listCandidates: vi.fn(async () => [candidate(), candidate({ id: 400, vehicleLabel: "ABC-123", value: 5_000 })]),
    });
    const result = await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.linkExpenses).toHaveBeenNthCalledWith(1, "3660", [400]);
    expect(p.linkExpenses).toHaveBeenNthCalledWith(2, "3662", [301]);
    expect(result).toEqual({ linked: 2 });
  });

  it("skips annulled EFKs", async () => {
    const p = ports({ listPendingEfks: vi.fn(async () => [efk({ annulled: true })]) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("skips EFKs older than the recent window", async () => {
    const p = ports({ listPendingEfks: vi.fn(async () => [efk({ date: "2026-11-01" })]) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("skips EFKs of another supplier", async () => {
    const p = ports({ listPendingEfks: vi.fn(async () => [efk({ nit: "900111222" })]) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("accepts an expense NIT with the check digit", async () => {
    const p = ports({ findExpenseForEfkLink: vi.fn(async () => expense({ nit: "744392319" })) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listCandidates).toHaveBeenCalled();
  });

  it("skips EFKs recorded before the expense was registered", async () => {
    const p = ports({ findExpenseForEfkLink: vi.fn(async () => expense({ createdAt: new Date("2026-12-21T09:00:00-05:00") })) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listCandidates).not.toHaveBeenCalled();
  });

  it("skips EFKs when the expense was registered more than 15 days before them", async () => {
    const p = ports({ findExpenseForEfkLink: vi.fn(async () => expense({ createdAt: new Date("2026-11-01T09:00:00-05:00") })) });
    await createEfkExpenseLink(p).linkPendingEfksForExpense(301, OPTIONS);
    expect(p.listCandidates).not.toHaveBeenCalled();
  });
});

describe("linkPendingEfksSafely", () => {
  const link = (impl: () => Promise<{ linked: number }>) => ({ linkPendingEfksForExpense: vi.fn(impl) });

  it("links every saved expense", async () => {
    const l = link(async () => ({ linked: 1 }));
    await linkPendingEfksSafely(l, [1, 2], OPTIONS, vi.fn());
    expect(l.linkPendingEfksForExpense).toHaveBeenCalledWith(1, OPTIONS);
    expect(l.linkPendingEfksForExpense).toHaveBeenCalledWith(2, OPTIONS);
  });

  it("never throws when linking fails, logs it and goes on with the rest", async () => {
    const log = vi.fn();
    const l = link(async () => {
      throw new Error("db down");
    });
    await expect(linkPendingEfksSafely(l, [1, 2], OPTIONS, log)).resolves.toBeUndefined();
    expect(l.linkPendingEfksForExpense).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith("efk link after save failed", expect.any(Error));
  });

  it("ignores a missing expense id", async () => {
    const l = link(async () => ({ linked: 0 }));
    await linkPendingEfksSafely(l, [null], OPTIONS, vi.fn());
    expect(l.linkPendingEfksForExpense).not.toHaveBeenCalled();
  });
});
