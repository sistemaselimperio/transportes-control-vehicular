import { describe, expect, it } from "vitest";
import { createCashMcpQueries } from "./cash-mcp-queries";
import { boxInput, expenseRow, fakeRepository, mcpUser, pendingEfk, expenseWithoutEfk } from "./fake-repository";
import { allowedTools } from "./mcp-access";

const repository = () =>
  fakeRepository({
    pettyCash: {
      u1: {
        initialBalance: 1000,
        // Stored out of order: the chain goes by date.
        ledgers: [
          { id: 2, number: 2, date: "2026-12-10", compenseAmount: 200, expensesTotal: 300 },
          { id: 1, number: 1, date: "2026-12-01", compenseAmount: 500, expensesTotal: 100 },
        ],
        reviewCounts: { 2: 3 },
        expenses: { 2: [expenseRow(30, { vehicleLabel: "TRN084", extraVehicles: ["AAA111"], attachment: { name: "f.pdf", mimeType: "application/pdf" }, needsReview: true })] },
      },
      other: { initialBalance: 9, ledgers: [{ id: 9, number: 7, date: "2026-12-10", compenseAmount: 0, expensesTotal: 0 }] },
    },
    expenseDates: new Map([[30, new Date("2026-12-11T02:00:00Z")]]),
    pendingEfks: [pendingEfk("10"), pendingEfk("11")],
    expensesWithoutEfk: { u1: [expenseWithoutEfk(30)], other: [expenseWithoutEfk(99)] },
    boxes: {
      u1: [
        boxInput(1, "2026-12-22", { openingBalance: 100, countedTotal: 150, status: "closed" }),
        boxInput(2, "2026-12-23", { manualIncomeTotal: 50, ec1Total: 40, egtTotal: 10, countedTotal: 140 }),
      ],
      other: [boxInput(5, "2026-12-23")],
    },
    boxContents: {
      2: {
        entries: [
          { id: 1, kind: "expense", company: "EC1", voucherNumber: "123", detail: "Peaje", value: 40, source: "import" },
          { id: 2, kind: "income", company: null, voucherNumber: null, detail: "Abono", value: 50, source: "manual" },
        ],
        counts: { 100: 1, 50: 2 },
      },
    },
    boxAuthors: new Map([[2, { createdBy: "u9", createdByName: "Luz" }]]),
  });

const queries = () => createCashMcpQueries(repository());
const cashier = () => mcpUser({ pettyCash: true });
const daily = () => mcpUser({ dailyCash: true });

describe("cash tools permissions", () => {
  it("gives the petty-cash tools only with the flag, whatever the role", () => {
    expect(allowedTools(mcpUser({ pettyCash: true }))).toEqual(["resumen_caja_menor", "gastos_caja_menor", "efk_pendientes", "resumen_hoy"]);
    expect(allowedTools(mcpUser({ role: "superadmin" }))).not.toContain("resumen_caja_menor");
  });

  it("gives the daily cash to the owner and to the members of a chain", () => {
    expect(allowedTools(mcpUser({ dailyCash: true }))).toEqual(["caja_diaria", "resumen_hoy"]);
    expect(allowedTools(mcpUser({ memberOf: "owner" }))).toEqual(["caja_diaria", "resumen_hoy"]);
  });

  it("refuses every read without the permission", async () => {
    const nobody = mcpUser({ role: "superadmin" });
    await expect(queries().pettyCashSummary(nobody)).rejects.toThrow("permiso");
    await expect(queries().pettyCashExpenses(nobody, {})).rejects.toThrow("permiso");
    await expect(queries().pendingEfks(nobody, {})).rejects.toThrow("permiso");
    await expect(queries().dailyCash(nobody, {})).rejects.toThrow("permiso");
  });
});

describe("pettyCashSummary", () => {
  it("returns the chained figures of the user's own ledgers", async () => {
    expect(await queries().pettyCashSummary(cashier())).toEqual({
      total_planillas: 2,
      saldo_actual: 1300,
      ultima_planilla: { numero: 2, fecha: "2026-12-10", saldo_inicial: 1400, compensacion: 200, total: 1600, gastado: 300, saldo_final: 1300 },
      total_por_revisar: 3,
      planillas_por_revisar: [{ numero: 2, por_revisar: 3 }],
    });
  });

  it("is empty for a user without ledgers", async () => {
    const result = await queries().pettyCashSummary(mcpUser({ pettyCash: true, userId: "new" }));
    expect(result).toMatchObject({ total_planillas: 0, saldo_actual: 0, ultima_planilla: null });
  });
});

describe("pettyCashExpenses", () => {
  it("lists the latest ledger by default, without attachment data", async () => {
    const result = await queries().pettyCashExpenses(cashier(), {});
    expect(result.planilla).toMatchObject({ numero: 2, saldo_final: 1300 });
    expect(result.gastos).toEqual([
      {
        id: 30,
        registrado_el: "2026-12-10",
        detalle: "Gasto 30",
        factura: null,
        valor: 1000,
        proveedor: "Ferretería",
        nit: "900",
        empresa: "EC1",
        placas: ["TRN084", "AAA111"],
        efk: null,
        por_revisar: true,
        posible_duplicado: false,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("f.pdf");
  });

  it("never reads another user's ledger", async () => {
    await expect(queries().pettyCashExpenses(cashier(), { numero_libro: 7 })).rejects.toThrow("no existe");
  });

  it("paginates by page number", async () => {
    const result = await queries().pettyCashExpenses(cashier(), { pagina: 2 });
    expect(result).toMatchObject({ pagina: 2, total: 1, siguiente_pagina: null, gastos: [] });
  });
});

describe("pendingEfks", () => {
  it("returns the company EFKs and only the user's expenses without EFK", async () => {
    const result = await queries().pendingEfks(cashier(), { limite: 1 });
    expect(result.efks).toMatchObject({ total: 2, siguiente_offset: 1 });
    expect(result.efks.filas.map((e) => e.numero)).toEqual(["10"]);
    expect(result.gastos_sin_efk.filas.map((e) => e.id)).toEqual([30]);
  });
});

describe("dailyCash", () => {
  it("lists the recent boxes, newest first, without arguments", async () => {
    const result = await queries().dailyCash(daily(), {});
    expect(result).toMatchObject({ total: 2 });
    expect((result as { cajas: Array<{ id: number }> }).cajas.map((b) => b.id)).toEqual([2, 1]);
  });

  it("returns one box by date with its chain figures, entries and arqueo", async () => {
    const result = await queries().dailyCash(daily(), { fecha: "2026-12-23" });
    expect(result).toMatchObject({
      caja: { id: 2, fecha: "2026-12-23", estado: "open", saldo_inicial: 150, arrastrado_de: "2026-12-22", total_ingresos: 200, egresos_ec1: 40, egresos_egt: 10, esperado: 150, contado: 140, diferencia: -10, creada_por: "Luz" },
      movimientos: [
        { tipo: "egreso", empresa: "EC1", comprobante: "123", detalle: "Peaje", valor: 40, origen: "importado" },
        { tipo: "ingreso", empresa: null, comprobante: null, detalle: "Abono", valor: 50, origen: "manual" },
      ],
      arqueo: [
        { denominacion: 100, cantidad: 1 },
        { denominacion: 50, cantidad: 2 },
      ],
    });
  });

  it("lets a member read the owner's chain and nothing else", async () => {
    const member = mcpUser({ memberOf: "u1", userId: "u9" });
    expect(await queries().dailyCash(member, { caja_id: 2 })).toMatchObject({ caja: { id: 2 } });
    await expect(queries().dailyCash(member, { caja_id: 5 })).rejects.toThrow("no existe");
  });

  it("refuses unknown or impossible dates and both selectors at once", async () => {
    await expect(queries().dailyCash(daily(), { fecha: "2026-01-01" })).rejects.toThrow("no existe");
    await expect(queries().dailyCash(daily(), { fecha: "2026-02-31" })).rejects.toThrow("Fecha inválida");
    await expect(queries().dailyCash(daily(), { fecha: "2026-12-23", caja_id: 2 })).rejects.toThrow("no ambos");
  });
});
