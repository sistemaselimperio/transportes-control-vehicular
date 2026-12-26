/**
 * Read-only queries of the cotero payments, only for the users flagged with them.
 *
 * The answers go to third-party AI providers, so a cotero is a name and nothing else: never the cédula,
 * phone or bank account, nor the grouping key (it may hold the cédula), the receipt image or what the AI
 * read from it. Built field by field; do not add a field without the owner's decision.
 */
import { groupByCotero } from "@/modules/cotero-payments/domain/cotero-identity";
import type { ReceiptPayUnit } from "@/modules/cotero-payments/domain/pay-unit";
import { formatVehiclePlate } from "@/modules/cotero-payments/domain/plates";
import { totalsOfReceipts, type ReceiptRow } from "@/modules/cotero-payments/domain/receipt-rules";
import type { ReceiptStatus } from "@/modules/cotero-payments/domain/settlement-rules";
import { matchesQuery } from "@/modules/shared/domain/search-key";
import { assertAllowed, assertDate, McpQueryError, pageOf, type McpUser } from "./mcp-access";

export type CoteroReceiptMcpRow = Pick<
  ReceiptRow,
  | "id"
  | "receiptNumber"
  | "date"
  | "coteroKey"
  | "coteroName"
  | "vehiclePlate"
  | "trailerPlate"
  | "privateVehicle"
  | "payUnit"
  | "tons"
  | "bags"
  | "tariffPerTon"
  | "tariffPerBag"
  | "amount"
  | "status"
  | "settlementNumber"
>;

export interface CoteroMcpRepository {
  /** Every receipt, newest day first. */
  loadCoteroReceipts(): Promise<CoteroReceiptMcpRow[]>;
}

export const RECEIPT_STATUS_FILTERS = ["pendiente", "liquidado", "pagado"] as const;
export type ReceiptStatusFilter = (typeof RECEIPT_STATUS_FILTERS)[number];

const STATUS_KEYS: Record<ReceiptStatus, ReceiptStatusFilter> = { pending: "pendiente", settled: "liquidado", paid: "pagado" };
const UNIT_KEYS: Record<ReceiptPayUnit, string> = { ton: "tonelada", bag: "bulto", fixed: "valor_fijo" };

const plateOf = (stored: string | null) => (stored ? formatVehiclePlate(stored) : null);

const describeReceipt = (r: CoteroReceiptMcpRow) => ({
  numero: r.receiptNumber,
  fecha: r.date,
  cotero: r.coteroName,
  placa: plateOf(r.vehiclePlate),
  remolque: plateOf(r.trailerPlate),
  vehiculo_particular: r.privateVehicle,
  unidad: UNIT_KEYS[r.payUnit],
  cantidad: r.payUnit === "fixed" ? null : r.payUnit === "bag" ? r.bags : r.tons,
  tarifa: r.payUnit === "bag" ? r.tariffPerBag : r.tariffPerTon,
  valor: r.amount,
  estado: STATUS_KEYS[r.status],
  liquidacion: r.settlementNumber,
});

const sum = (rows: readonly CoteroReceiptMcpRow[]) => rows.reduce((total, r) => total + r.amount, 0);

export function createCoteroMcpQueries(repository: CoteroMcpRepository) {
  return {
    async payments(user: McpUser, input: { desde?: string; hasta?: string; cotero?: string; estado?: ReceiptStatusFilter; pagina?: number }) {
      assertAllowed(user, "pagos_coteros");
      const from = input.desde === undefined ? null : assertDate(input.desde);
      const to = input.hasta === undefined ? null : assertDate(input.hasta);
      if (from && to && to < from) throw new McpQueryError("La fecha final es anterior a la inicial.");
      const found = (await repository.loadCoteroReceipts()).filter(
        (r) =>
          (!from || r.date >= from) &&
          (!to || r.date <= to) &&
          (!input.estado || STATUS_KEYS[r.status] === input.estado) &&
          // By name only: a match on the cédula would confirm it.
          matchesQuery([r.coteroName], input.cotero ?? ""),
      );
      const totals = totalsOfReceipts(found);
      const { page, paging } = pageOf(found, input.pagina);
      return {
        ...paging,
        // Of everything found, not only of this page.
        totales: { recibos: totals.count, valor: totals.amount, toneladas: totals.tons, bultos: totals.bags },
        recibos: page.map(describeReceipt),
      };
    },

    /** What is still owed: the receipts not yet settled and the settled ones not yet paid. */
    async balances(user: McpUser) {
      assertAllowed(user, "saldo_coteros");
      const owed = (await repository.loadCoteroReceipts()).filter((r) => r.status !== "paid");
      const coteros = groupByCotero(owed.map((r) => ({ ...r, coteroDocument: null })))
        .map((group) => ({
          cotero: group.name,
          por_liquidar: sum(group.items.filter((r) => r.status === "pending")),
          liquidado_sin_pagar: sum(group.items.filter((r) => r.status === "settled")),
          total: sum(group.items),
          recibos: group.items.length,
        }))
        .sort((a, b) => b.total - a.total || a.cotero.localeCompare(b.cotero, "es"));
      return { total_adeudado: sum(owed), coteros };
    },
  };
}

export type CoteroMcpQueries = ReturnType<typeof createCoteroMcpQueries>;
