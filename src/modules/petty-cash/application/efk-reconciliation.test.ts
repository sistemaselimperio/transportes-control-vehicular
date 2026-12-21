import { describe, expect, it, vi } from "vitest";
import { createEfkReconciliation, type EfkReconciliationPorts } from "./efk-reconciliation";
import { PettyCashError } from "./petty-cash-commands";

const USER = "user-1";

function ports(over: Partial<EfkReconciliationPorts> = {}): EfkReconciliationPorts {
  return {
    findEfk: vi.fn(async () => ({ number: "3659", annulled: false })),
    assignManual: vi.fn(async (_user: string, _number: string, ids: number[]) => ids.length),
    unlinkSyscafeExpense: vi.fn(async () => true),
    ...over,
  };
}

describe("assignEfk", () => {
  it("assigns the EFK to the user's expenses as a manual link", async () => {
    const p = ports();
    await createEfkReconciliation(p).assignEfk(USER, { number: "3659", expenseIds: [1, 2] });
    expect(p.assignManual).toHaveBeenCalledWith(USER, "3659", [1, 2]);
  });

  it("refuses an EFK that does not exist", async () => {
    const p = ports({ findEfk: vi.fn(async () => null) });
    await expect(createEfkReconciliation(p).assignEfk(USER, { number: "1", expenseIds: [1] })).rejects.toBeInstanceOf(PettyCashError);
    expect(p.assignManual).not.toHaveBeenCalled();
  });

  it("refuses an annulled EFK", async () => {
    const p = ports({ findEfk: vi.fn(async () => ({ number: "3659", annulled: true })) });
    await expect(createEfkReconciliation(p).assignEfk(USER, { number: "3659", expenseIds: [1] })).rejects.toThrow(/anulado/);
    expect(p.assignManual).not.toHaveBeenCalled();
  });

  it("refuses when some expense is not the user's or already has an EFK", async () => {
    const p = ports({ assignManual: vi.fn(async () => 1) });
    await expect(createEfkReconciliation(p).assignEfk(USER, { number: "3659", expenseIds: [1, 2] })).rejects.toBeInstanceOf(PettyCashError);
  });

  it("does not repeat an expense", async () => {
    const p = ports();
    await createEfkReconciliation(p).assignEfk(USER, { number: "3659", expenseIds: [1, 1, 2] });
    expect(p.assignManual).toHaveBeenCalledWith(USER, "3659", [1, 2]);
  });
});

describe("unlinkEfk", () => {
  it("releases an expense linked from SysCafé", async () => {
    const p = ports();
    await createEfkReconciliation(p).unlinkEfk(USER, 5);
    expect(p.unlinkSyscafeExpense).toHaveBeenCalledWith(USER, 5);
  });

  it("refuses an expense that is not linked from SysCafé or is not the user's", async () => {
    const p = ports({ unlinkSyscafeExpense: vi.fn(async () => false) });
    await expect(createEfkReconciliation(p).unlinkEfk(USER, 5)).rejects.toBeInstanceOf(PettyCashError);
  });
});
