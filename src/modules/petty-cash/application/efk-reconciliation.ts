/**
 * What a user does by hand with the EFKs of SysCafé: assign one to expenses the sync could not match,
 * or release an expense the sync linked wrongly. Always scoped to the user's own ledgers.
 */
import type { AssignEfkInput } from "./efk-schemas";
import { PettyCashError } from "./petty-cash-commands";

export interface EfkReconciliationPorts {
  findEfk(number: string): Promise<{ number: string; annulled: boolean } | null>;
  /**
   * All or none: sets the EFK, as confirmed by a person, on these expenses of the user's ledgers that
   * have none. Returns how many were set (fewer than asked means none was).
   */
  assignManual(userId: string, number: string, expenseIds: number[]): Promise<number>;
  /** Clears the EFK of an expense of the user that was linked from SysCafé, and stops the sync from linking that EFK again. */
  unlinkSyscafeExpense(userId: string, expenseId: number): Promise<boolean>;
}

export function createEfkReconciliation(ports: EfkReconciliationPorts) {
  return {
    async assignEfk(userId: string, input: AssignEfkInput) {
      const efk = await ports.findEfk(input.number);
      if (!efk) throw new PettyCashError("El EFK no existe.");
      if (efk.annulled) throw new PettyCashError("El EFK está anulado.");
      const ids = [...new Set(input.expenseIds)];
      if ((await ports.assignManual(userId, efk.number, ids)) !== ids.length) {
        throw new PettyCashError("Algún gasto ya tiene EFK o no existe. Actualiza la lista e intenta de nuevo.");
      }
    },

    async unlinkEfk(userId: string, expenseId: number) {
      if (!(await ports.unlinkSyscafeExpense(userId, expenseId))) {
        throw new PettyCashError("Este gasto no tiene un EFK vinculado desde SysCafé.");
      }
    },
  };
}
