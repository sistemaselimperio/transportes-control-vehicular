/**
 * Read-only queries of the petty cash, the SysCafé EFKs and the daily cash. The petty cash is always the
 * user's own; the daily cash is the chain the user owns or is a member of. Neither id comes from a tool
 * argument, and no attachment name or path leaves the server.
 */
import { computeBoxChain, type BoxFigures, type BoxInput } from "@/modules/daily-cash/domain/box-balances";
import { DENOMINATIONS } from "@/modules/daily-cash/domain/cash-count";
import type { EntryRow } from "@/modules/daily-cash/domain/daily-cash-rows";
import { computeLedgerChain, type LedgerBalance } from "@/modules/petty-cash/domain/ledger-balances";
import type { ExpenseRow, ExpenseWithoutEfkRow, LedgerFigures, LedgerSheet, PendingEfkRow } from "@/modules/petty-cash/domain/petty-cash-rows";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { assertAllowed, assertDate, dailyCashOf, DEFAULT_LIMIT, McpQueryError, paginate, type McpUser } from "./mcp-access";

export interface CashMcpRepository {
  loadLedgerFigures(userId: string): Promise<LedgerFigures>;
  loadReviewCounts(userId: string): Promise<Record<number, number>>;
  loadLedgerSheet(userId: string, selector: { number: number }): Promise<LedgerSheet | null>;
  /** When each expense was registered, by expense id. */
  loadExpenseDates(expenseIds: readonly number[]): Promise<Map<number, Date>>;
  loadPendingEfks(): Promise<PendingEfkRow[]>;
  loadExpensesWithoutEfk(userId: string): Promise<ExpenseWithoutEfkRow[]>;
  loadBoxInputs(ownerId: string): Promise<BoxInput[]>;
  loadBoxContents(ownerId: string, id: number): Promise<{ entries: EntryRow[]; counts: Record<number, number> } | null>;
  loadBoxAuthors(ownerId: string): Promise<Map<number, { createdBy: string | null; createdByName: string | null }>>;
}

/** Boxes listed when `caja_diaria` gets no date or id. */
export const RECENT_BOXES = 15;

const describeLedger = (l: LedgerBalance) => ({
  numero: l.number,
  fecha: l.date,
  saldo_inicial: l.openingBalance,
  compensacion: l.compenseAmount,
  total: l.total,
  gastado: l.totalExpenses,
  saldo_final: l.closingBalance,
});

const describeExpense = (e: ExpenseRow, registeredAt: Date | undefined) => ({
  id: e.id,
  registrado_el: registeredAt ? todayInBogota(registeredAt) : null,
  detalle: e.detail,
  factura: e.invoiceNumber,
  valor: e.value,
  proveedor: e.supplierName,
  nit: e.nit,
  empresa: e.company,
  placas: [...(e.vehicleLabel ? [e.vehicleLabel] : []), ...e.extraVehicles],
  efk: e.efk,
  por_revisar: e.needsReview,
  posible_duplicado: e.possibleDuplicate,
});

const describeBox = (b: BoxFigures) => ({
  id: b.id,
  fecha: b.date,
  estado: b.status,
  saldo_inicial: b.openingIncome,
  arrastrado_de: b.carriedFromDate,
  ingresos_manuales: b.manualIncomeTotal,
  total_ingresos: b.totalIncomes,
  egresos_ec1: b.ec1Total,
  egresos_egt: b.egtTotal,
  total_egresos: b.totalExpenses,
  esperado: b.expected,
  contado: b.counted,
  diferencia: b.difference,
});

const describeEntry = (e: EntryRow) => ({
  tipo: e.kind === "income" ? "ingreso" : "egreso",
  empresa: e.company,
  comprobante: e.voucherNumber,
  detalle: e.detail,
  valor: e.value,
  origen: e.source === "import" ? "importado" : "manual",
});

export function createCashMcpQueries(repository: CashMcpRepository) {
  async function ledgerChain(userId: string) {
    const figures = await repository.loadLedgerFigures(userId);
    return { initialBalance: figures.initialBalance, chain: computeLedgerChain(figures.initialBalance, figures.ledgers) };
  }

  return {
    async pettyCashSummary(user: McpUser) {
      assertAllowed(user, "resumen_caja_menor");
      const userId = user.actor.userId;
      const [{ initialBalance, chain }, review] = await Promise.all([ledgerChain(userId), repository.loadReviewCounts(userId)]);
      const last = chain.at(-1);
      const pending = chain.flatMap((l) => (review[l.id] ? [{ numero: l.number, por_revisar: review[l.id] }] : []));
      return {
        total_planillas: chain.length,
        saldo_actual: last?.closingBalance ?? initialBalance,
        ultima_planilla: last ? describeLedger(last) : null,
        total_por_revisar: pending.reduce((sum, p) => sum + p.por_revisar, 0),
        planillas_por_revisar: pending,
      };
    },

    async pettyCashExpenses(user: McpUser, input: { numero_libro?: number; pagina?: number }) {
      assertAllowed(user, "gastos_caja_menor");
      const userId = user.actor.userId;
      const number = input.numero_libro ?? (await ledgerChain(userId)).chain.at(-1)?.number;
      const sheet = number === undefined ? null : await repository.loadLedgerSheet(userId, { number });
      if (!sheet && input.numero_libro !== undefined) throw new McpQueryError(`La planilla ${input.numero_libro} no existe.`);

      const pagina = Math.max(1, input.pagina ?? 1);
      const { page, total, siguiente_offset } = paginate(sheet?.expenses ?? [], { offset: (pagina - 1) * DEFAULT_LIMIT });
      const dates = await repository.loadExpenseDates(page.map((e) => e.id));
      return {
        planilla: sheet ? describeLedger(sheet.balance) : null,
        pagina,
        total,
        siguiente_pagina: siguiente_offset === null ? null : pagina + 1,
        gastos: page.map((e) => describeExpense(e, dates.get(e.id))),
      };
    },

    async pendingEfks(user: McpUser, input: { limite?: number; offset?: number }) {
      assertAllowed(user, "efk_pendientes");
      const [efks, expenses] = await Promise.all([repository.loadPendingEfks(), repository.loadExpensesWithoutEfk(user.actor.userId)]);
      const { page: efkPage, ...efkPaging } = paginate(efks, input);
      const { page: expensePage, ...expensePaging } = paginate(expenses, input);
      return {
        efks: {
          ...efkPaging,
          filas: efkPage.map((e) => ({ numero: e.number, fecha: e.date, nit: e.nit, valor: e.value, detalle: e.detail, placas: e.plates })),
        },
        gastos_sin_efk: {
          ...expensePaging,
          filas: expensePage.map((e) => ({
            id: e.id,
            planilla: e.ledgerNumber,
            registrado_el: e.registeredOn,
            detalle: e.detail,
            valor: e.value,
            proveedor: e.supplierName,
            nit: e.nit,
            placas: [...(e.vehicleLabel ? [e.vehicleLabel] : []), ...e.extraVehicles],
          })),
        },
      };
    },

    async dailyCash(user: McpUser, input: { fecha?: string; caja_id?: number; limite?: number; offset?: number }) {
      assertAllowed(user, "caja_diaria");
      // Never null here: the rule above already required an access.
      const { ownerId } = dailyCashOf(user)!;
      if (input.fecha !== undefined && input.caja_id !== undefined) throw new McpQueryError("Indica fecha o caja_id, no ambos.");
      const date = input.fecha === undefined ? undefined : assertDate(input.fecha);
      const chain = computeBoxChain(await repository.loadBoxInputs(ownerId));

      if (date === undefined && input.caja_id === undefined) {
        const { page, ...paging } = paginate([...chain].reverse(), { limite: input.limite ?? RECENT_BOXES, offset: input.offset });
        return { ...paging, cajas: page.map(describeBox) };
      }

      const box = chain.find((b) => (date === undefined ? b.id === input.caja_id : b.date === date));
      const contents = box ? await repository.loadBoxContents(ownerId, box.id) : null;
      if (!box || !contents) throw new McpQueryError("Esa caja no existe.");
      const author = (await repository.loadBoxAuthors(ownerId)).get(box.id);
      const { page, ...paging } = paginate(contents.entries, input);
      return {
        caja: { ...describeBox(box), creada_por: author?.createdByName ?? null },
        ...paging,
        movimientos: page.map(describeEntry),
        arqueo: DENOMINATIONS.filter((d) => contents.counts[d]).map((d) => ({ denominacion: d, cantidad: contents.counts[d] })),
      };
    },
  };
}

export type CashMcpQueries = ReturnType<typeof createCashMcpQueries>;
