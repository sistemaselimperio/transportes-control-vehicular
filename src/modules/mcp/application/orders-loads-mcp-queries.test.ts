import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { balanceRow, clientRow, fakeRepository, loadLine, loadRow, mcpUser, orderLine, orderRow } from "./fake-repository";
import { McpQueryError } from "./mcp-access";
import { createOrdersLoadsMcpQueries } from "./orders-loads-mcp-queries";

const loader = mcpUser({ role: "loader" });
const outsider = mcpUser({ role: "admin" });
const queries = (data: Parameters<typeof fakeRepository>[0]) => createOrdersLoadsMcpQueries(fakeRepository(data));

const orders = [
  orderRow(1, { timeWindow: "7–11 a.m.", note: "Portón" }),
  orderRow(2, { partial: true, lines: [orderLine(), orderLine({ id: 2, supplier: "Finca", bags: 10 })] }),
  orderRow(3, { status: "entregado", deliveredAt: "2026-12-23", pendingSuppliers: [] }),
  orderRow(4, { status: "anulado", pendingSuppliers: [] }),
  orderRow(5, { deliveryDate: "2026-12-30", lines: [orderLine({ clientId: 2, clientName: "Hacienda Sol" })] }),
];

describe("pedidos_por_fecha", () => {
  it("returns the orders of a day with their weights and derived status, annulled ones hidden", async () => {
    const result = await queries({ orders }).ordersByDate(loader, { desde: "2026-12-23" });
    expect(result).toMatchObject({ desde: "2026-12-23", hasta: "2026-12-23", total: 3, pagina: 1, siguiente_pagina: null });
    expect(result.pedidos.map((p) => [p.id, p.estado])).toEqual([
      [1, "pendiente"],
      [2, "cargado parcial"],
      [3, "entregado"],
    ]);
    expect(result.pedidos[0]).toEqual({
      id: 1,
      fecha_entrega: "2026-12-23",
      franja: "7–11 a.m.",
      nota: "Portón",
      estado: "pendiente",
      entregado_el: null,
      bultos: 100,
      toneladas: 4,
      lineas: [{ cliente: "Agropecuaria La Córdoba", finca: "El Prado", codigo: "L1", referencia: "Lechera", proveedor: "Italcol", bultos: 100, toneladas: 4 }],
    });
  });

  it("filters by status and by client, ignoring case and accents", async () => {
    const q = queries({ orders });
    expect((await q.ordersByDate(loader, { desde: "2026-12-23", estado: "Cargado parcial" })).pedidos.map((p) => p.id)).toEqual([2]);
    expect((await q.ordersByDate(loader, { desde: "2026-12-23", estado: "anulado" })).pedidos.map((p) => p.id)).toEqual([4]);
    expect((await q.ordersByDate(loader, { desde: "2026-12-01", hasta: "2026-12-31", cliente: "hacienda" })).pedidos.map((p) => p.id)).toEqual([5]);
    expect((await q.ordersByDate(loader, { desde: "2026-12-23", cliente: "cordoba" })).total).toBe(3);
  });

  it("pages the orders", async () => {
    const many = Array.from({ length: 60 }, (_, i) => orderRow(i + 1));
    const q = queries({ orders: many });
    expect(await q.ordersByDate(loader, { desde: "2026-12-23" })).toMatchObject({ total: 60, siguiente_pagina: 2 });
    expect((await q.ordersByDate(loader, { desde: "2026-12-23", pagina: 2 })).pedidos).toHaveLength(10);
  });

  it("refuses bad dates, ranges and statuses", async () => {
    const q = queries({ orders });
    await expect(q.ordersByDate(loader, { desde: "2026-02-31" })).rejects.toThrow(McpQueryError);
    await expect(q.ordersByDate(loader, { desde: "2026-12-23", hasta: "2026-12-22" })).rejects.toThrow(McpQueryError);
    await expect(q.ordersByDate(loader, { desde: "2026-12-01", hasta: "2027-01-01" })).rejects.toThrow("31 días");
    await expect(q.ordersByDate(loader, { desde: "2026-12-23", estado: "enviado" })).rejects.toThrow(McpQueryError);
  });
});

describe("pedidos_por_cargar", () => {
  it("returns only what is still to load", async () => {
    const result = await queries({ orders: [orders[1]!, orders[2]!] }).ordersToLoad(loader, {});
    expect(result).toMatchObject({ total: 1 });
    expect(result.pedidos[0]).toMatchObject({
      id: 2,
      proveedores_pendientes: ["Italcol"],
      clientes: [{ cliente: "Agropecuaria La Córdoba", fincas: ["El Prado"] }],
      bultos: 100,
      toneladas: 4,
      productos: [{ proveedor: "Italcol", referencia: "L1 · Lechera", bultos: 100, toneladas: 4 }],
    });
  });
});

describe("cargues_por_fecha", () => {
  const loads = [
    loadRow(1),
    loadRow(2, { supplier: "Finca", tons: 2, cost: 500, lines: [loadLine({ orderId: null, referenceId: null, referenceName: null, referenceCode: null, tons: 2, cost: 500 })] }),
    loadRow(3, { date: "2026-12-10" }),
  ];

  it("returns the loads with their lines and the totals of the whole range", async () => {
    const result = await queries({ loads }).loadsByDate(loader, { desde: "2026-12-23" });
    expect(result).toMatchObject({ total: 2, totales: { cargues: 2, toneladas: 6, costo: 1500 } });
    expect(result.cargues[0]).toEqual({
      id: 1,
      fecha: "2026-12-23",
      proveedor: "Italcol",
      placa: "TRN-084",
      notas: null,
      toneladas: 4,
      costo: 1000,
      lineas: [{ codigo: "L1", referencia: "Lechera", toneladas: 4, costo: 1000, siesa: "S1", pedido_proveedor: "P1", pedido_id: 1, cargue_libre: false }],
    });
    expect(result.cargues[1]!.lineas[0]).toMatchObject({ pedido_id: null, cargue_libre: true });
  });

  it("filters by supplier", async () => {
    const result = await queries({ loads }).loadsByDate(loader, { desde: "2026-12-01", hasta: "2026-12-31", proveedor: "Finca" });
    expect(result.cargues.map((c) => c.id)).toEqual([2]);
    expect(result.totales).toEqual({ cargues: 1, toneladas: 2, costo: 500 });
  });
});

describe("saldos_transporte", () => {
  it("returns the balances with bags left and their trips", async () => {
    const result = await queries({
      orders,
      balances: [
        balanceRow(1, { trips: [{ id: 1, date: "2026-12-24", plate: "ABC-123", bags: 10 }] }),
        balanceRow(2, { bags: 5, trips: [{ id: 2, date: "2026-12-24", plate: "ABC-123", bags: 5 }] }),
      ],
    }).transportBalances(loader, {});
    expect(result).toMatchObject({ total: 1 });
    expect(result.saldos).toEqual([
      {
        cargue_id: 1,
        pedido_id: 1,
        proveedor: "Italcol",
        clientes: ["Agropecuaria La Córdoba"],
        bultos_pendientes: 20,
        fecha_programada: "2026-12-24",
        placa: null,
        fecha_cargue: "2026-12-23",
        viajes: [{ fecha: "2026-12-24", placa: "ABC-123", bultos: 10 }],
      },
    ]);
  });
});

describe("buscar_cliente", () => {
  const clients = [
    clientRow(1, {
      name: "Agropecuaria La Córdoba",
      nit: "900",
      phone: "300",
      locations: [{ id: 1, clientId: 1, name: "El Prado", address: "Vereda 1", mapsUrl: null, latitude: 5, longitude: -73 }],
    }),
    clientRow(2, { name: "Hacienda Sol" }),
    clientRow(3, { name: "Hacienda Luna" }),
  ];

  it("finds clients by name with their fincas, ignoring case and accents", async () => {
    const result = await queries({ clients }).findClients(loader, { nombre: "CORDOBA" });
    expect(result).toMatchObject({ total: 1 });
    expect(result.clientes[0]).toMatchObject({ id: 1, nombre: "Agropecuaria La Córdoba", nit: "900", telefono: "300" });
    expect(result.clientes[0]!.fincas[0]).toMatchObject({ nombre: "El Prado", direccion: "Vereda 1" });
    expect(result.clientes[0]!.fincas[0]!.mapa).toContain("5,-73");
  });

  it("caps the results and refuses a blank name", async () => {
    const q = queries({ clients });
    expect(await q.findClients(loader, { nombre: "hacienda", limite: 1 })).toMatchObject({ total: 2, hay_mas: true });
    await expect(q.findClients(loader, { nombre: " - " })).rejects.toThrow(McpQueryError);
  });
});

describe("permissions", () => {
  it("refuses every query to a role without the sections", async () => {
    const q = queries({});
    await expect(q.ordersByDate(outsider, { desde: "2026-12-23" })).rejects.toThrow(ForbiddenError);
    await expect(q.ordersToLoad(outsider, {})).rejects.toThrow(ForbiddenError);
    await expect(q.loadsByDate(outsider, { desde: "2026-12-23" })).rejects.toThrow(ForbiddenError);
    await expect(q.transportBalances(outsider, {})).rejects.toThrow(ForbiddenError);
    await expect(q.findClients(outsider, { nombre: "a" })).rejects.toThrow(ForbiddenError);
  });
});
