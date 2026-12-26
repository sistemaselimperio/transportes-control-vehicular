/**
 * Read-only queries of the commercial sections (pedidos, cargues, clientes), for the roles that see each
 * one. The data is company-wide. The repository reads whole tables, so filtering and paging happen here.
 */
import type { ClientRow } from "@/modules/clients/domain/client-row";
import { buildMapsLink } from "@/modules/clients/domain/maps-link";
import { buildPendingBalances, type LoadBalanceRow } from "@/modules/loads/domain/load-balance";
import { buildPendingOrders } from "@/modules/loads/domain/load-pending";
import { filterLoads, totalsOfLoads, type LoadRow, type LoadSupplier } from "@/modules/loads/domain/load-rules";
import { round3 } from "@/modules/loads/domain/load-lines";
import {
  bagsToKg,
  filterOrders,
  kgToTons,
  ORDER_STATUSES,
  orderStatusLabel,
  orderTotals,
  type OrderRow,
} from "@/modules/orders/domain/order-rules";
import { daysBetween, type IsoDate } from "@/modules/shared/domain/dates";
import { matchesQuery, searchKey } from "@/modules/shared/domain/search-key";
import { assertAllowed, assertDate, clampLimit, DEFAULT_LIMIT, McpQueryError, paginate, type McpUser } from "./mcp-access";

export interface OrdersLoadsMcpRepository {
  /** `ids` narrows it to some orders. */
  loadOrderRows(ids?: readonly number[]): Promise<OrderRow[]>;
  loadKgPerBag(): Promise<number>;
  loadLoadRows(): Promise<LoadRow[]>;
  loadBalanceRows(): Promise<LoadBalanceRow[]>;
  loadClientRows(): Promise<ClientRow[]>;
}

/** Longest date range of the queries by date, counting both ends. */
export const MAX_RANGE_DAYS = 31;

/** The statuses a user can ask for: the order ones plus the partially loaded label. */
export const ORDER_STATUS_FILTERS = [...ORDER_STATUSES, "cargado parcial"] as const;

function dateRange(input: { desde: string; hasta?: string }): { from: IsoDate; to: IsoDate } {
  const from = assertDate(input.desde);
  const to = assertDate(input.hasta ?? input.desde);
  if (to < from) throw new McpQueryError("La fecha final es anterior a la inicial.");
  if (daysBetween(from, to) >= MAX_RANGE_DAYS) throw new McpQueryError(`El rango máximo es de ${MAX_RANGE_DAYS} días.`);
  return { from, to };
}

/** The status asked for, by its search key so case, spaces and "_" do not matter; null when none. */
function statusKey(value: string | undefined): string | null {
  if (value === undefined) return null;
  const wanted = searchKey(value);
  if (!ORDER_STATUS_FILTERS.some((s) => searchKey(s) === wanted)) {
    throw new McpQueryError(`Estado inválido: "${value}". Usa ${ORDER_STATUS_FILTERS.join(", ")}.`);
  }
  return wanted;
}

/** One page of `DEFAULT_LIMIT` items, counted from 1. */
function pageOf<T>(items: readonly T[], requested: number | undefined) {
  const pagina = Math.max(1, requested ?? 1);
  const { page, total, siguiente_offset } = paginate(items, { offset: (pagina - 1) * DEFAULT_LIMIT });
  return { page, paging: { pagina, total, siguiente_pagina: siguiente_offset === null ? null : pagina + 1 } };
}

const statusText = (order: OrderRow) => orderStatusLabel(order).toLowerCase();
const tonsOf = (bags: number, kgPerBag: number) => kgToTons(bagsToKg(bags, kgPerBag));

function describeOrder(order: OrderRow, kgPerBag: number) {
  const { bags, tons } = orderTotals(order.lines, kgPerBag);
  return {
    id: order.id,
    fecha_entrega: order.deliveryDate,
    franja: order.timeWindow,
    nota: order.note,
    estado: statusText(order),
    entregado_el: order.deliveredAt,
    bultos: bags,
    toneladas: tons,
    lineas: order.lines.map((l) => ({
      cliente: l.clientName,
      finca: l.locationName,
      codigo: l.referenceCode,
      referencia: l.referenceName,
      proveedor: l.supplier,
      bultos: l.bags,
      toneladas: tonsOf(l.bags, kgPerBag),
    })),
  };
}

function describeLoad(load: LoadRow) {
  return {
    id: load.id,
    fecha: load.date,
    proveedor: load.supplier,
    placa: load.plate,
    notas: load.notes,
    toneladas: load.tons,
    costo: load.cost,
    lineas: load.lines.map((l) => ({
      codigo: l.referenceCode,
      referencia: l.referenceName,
      toneladas: l.tons,
      costo: l.cost,
      siesa: l.siesaNumber,
      pedido_proveedor: l.orderNumber,
      pedido_id: l.orderId,
      cargue_libre: l.orderId === null,
    })),
  };
}

export function createOrdersLoadsMcpQueries(repository: OrdersLoadsMcpRepository) {
  return {
    async ordersByDate(user: McpUser, input: { desde: string; hasta?: string; estado?: string; cliente?: string; pagina?: number }) {
      assertAllowed(user, "pedidos_por_fecha");
      const { from, to } = dateRange(input);
      const status = statusKey(input.estado);
      const [orders, kgPerBag] = await Promise.all([repository.loadOrderRows(), repository.loadKgPerBag()]);
      const found = filterOrders(orders, { statuses: ORDER_STATUSES, from, to })
        // Annulled orders only show when asked for, as on the orders page.
        .filter((o) => (status === null ? o.status !== "anulado" : searchKey(statusText(o)) === status))
        .filter((o) => !input.cliente || o.lines.some((l) => matchesQuery([l.clientName], input.cliente!)))
        .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate) || a.id - b.id);
      const { page, paging } = pageOf(found, input.pagina);
      return { desde: from, hasta: to, ...paging, pedidos: page.map((o) => describeOrder(o, kgPerBag)) };
    },

    async ordersToLoad(user: McpUser, input: { limite?: number; offset?: number }) {
      assertAllowed(user, "pedidos_por_cargar");
      const [orders, kgPerBag] = await Promise.all([repository.loadOrderRows(), repository.loadKgPerBag()]);
      const { page, ...paging } = paginate(buildPendingOrders(orders, kgPerBag), input);
      return {
        ...paging,
        pedidos: page.map((o) => ({
          id: o.id,
          fecha_entrega: o.deliveryDate,
          franja: o.timeWindow,
          proveedores_pendientes: o.suppliers,
          clientes: o.places.map((p) => ({ cliente: p.clientName, fincas: p.fincas })),
          bultos: o.bags,
          toneladas: o.tons,
          productos: o.parts
            .filter((part) => part.pending)
            .flatMap((part) => part.products.map((p) => ({ proveedor: part.supplier, referencia: p.label, bultos: p.bags, toneladas: p.tons }))),
        })),
      };
    },

    async loadsByDate(user: McpUser, input: { desde: string; hasta?: string; proveedor?: LoadSupplier; pagina?: number }) {
      assertAllowed(user, "cargues_por_fecha");
      const { from, to } = dateRange(input);
      const found = filterLoads(await repository.loadLoadRows(), { supplier: input.proveedor ?? null, from, to });
      const totals = totalsOfLoads(found);
      const { page, paging } = pageOf(found, input.pagina);
      return {
        desde: from,
        hasta: to,
        ...paging,
        // Of the whole range, not only of this page.
        totales: { cargues: totals.count, toneladas: round3(totals.tons), costo: totals.cost },
        cargues: page.map(describeLoad),
      };
    },

    async transportBalances(user: McpUser, input: { limite?: number; offset?: number }) {
      assertAllowed(user, "saldos_transporte");
      const balances = await repository.loadBalanceRows();
      const orders = await repository.loadOrderRows([...new Set(balances.map((b) => b.orderId))]);
      const { page, ...paging } = paginate(buildPendingBalances(balances, orders), input);
      return {
        ...paging,
        saldos: page.map((b) => ({
          cargue_id: b.loadId,
          pedido_id: b.orderId,
          proveedor: b.supplier,
          clientes: b.clients,
          bultos_pendientes: b.remaining,
          fecha_programada: b.scheduledDate,
          placa: b.plate,
          fecha_cargue: b.originalDate,
          viajes: b.trips.map((t) => ({ fecha: t.date, placa: t.plate, bultos: t.bags })),
        })),
      };
    },

    async findClients(user: McpUser, input: { nombre: string; limite?: number }) {
      assertAllowed(user, "buscar_cliente");
      // A query without letters or digits would match every client.
      if (searchKey(input.nombre) === "") throw new McpQueryError("Escribe el nombre del cliente.");
      // By name only, so not `filterClients`, which also matches the NIT.
      const found = (await repository.loadClientRows()).filter((c) => matchesQuery([c.name], input.nombre));
      const page = found.slice(0, clampLimit(input.limite));
      return {
        total: found.length,
        hay_mas: found.length > page.length,
        clientes: page.map((client) => ({
          id: client.id,
          nombre: client.name,
          nit: client.nit,
          telefono: client.phone,
          notas: client.notes,
          fincas: client.locations.map((l) => ({ nombre: l.name, direccion: l.address, mapa: buildMapsLink(l) })),
        })),
      };
    },
  };
}

export type OrdersLoadsMcpQueries = ReturnType<typeof createOrdersLoadsMcpQueries>;
