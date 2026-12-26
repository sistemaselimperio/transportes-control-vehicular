import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { createCoteroMcpQueries } from "./cotero-mcp-queries";
import { coteroReceipt, fakeRepository, mcpUser } from "./fake-repository";
import { allowedTools, McpQueryError } from "./mcp-access";

const TOOLS = ["pagos_coteros", "saldo_coteros"];

/** What a careless mapper would leak: every fake row carries it. */
const SECRETS = {
  coteroDocument: "1098765432",
  filePath: "cotero/recibo-secreto.pdf",
  paymentAccount: "3009998877",
  driverName: "Conductor Secreto",
  raw: "OPENAI-SECRETO",
};

const receipts = [
  coteroReceipt(3, { date: "2026-12-24", payUnit: "bag", tons: null, bags: 100, tariffPerTon: null, tariffPerBag: 500, amount: 50000 }),
  coteroReceipt(2, { date: "2026-12-22", status: "settled", settlementNumber: 4, amount: 30000, privateVehicle: true, vehiclePlate: "" }),
  coteroReceipt(1, { date: "2026-12-20", status: "paid", settlementNumber: 3, amount: 80000 }),
  coteroReceipt(9, { date: "2026-12-21", coteroKey: "name:pedro", coteroName: "Pedro Bulto", payUnit: "fixed", tons: null, tariffPerTon: null, amount: 15000 }),
]
  .map((r) => ({ ...SECRETS, ...r }))
  .sort((a, b) => b.date.localeCompare(a.date));

const queries = createCoteroMcpQueries(fakeRepository({ coteroReceipts: receipts }));
const user = mcpUser({ coteros: true });

function expectNoSecrets(value: unknown) {
  const json = JSON.stringify(value);
  for (const [key, secret] of Object.entries(SECRETS)) {
    expect(json).not.toContain(secret);
    expect(json).not.toContain(`"${key}"`);
  }
  expect(json).not.toContain("coteroKey");
  expect(json).not.toContain("doc:");
}

describe("cotero MCP permissions", () => {
  it("follows the cotero flag, never the role", () => {
    expect(allowedTools(user).filter((t) => TOOLS.includes(t))).toEqual(TOOLS);
    for (const role of ["superadmin", "admin", "staff"] as const) {
      expect(allowedTools(mcpUser({ role })).filter((t) => TOOLS.includes(t))).toEqual([]);
    }
  });

  it("refuses the queries without the flag", async () => {
    const other = mcpUser({ role: "superadmin" });
    await expect(queries.payments(other, {})).rejects.toThrow(ForbiddenError);
    await expect(queries.balances(other)).rejects.toThrow(ForbiddenError);
  });
});

describe("pagos_coteros", () => {
  it("answers the receipts with their totals and no private data", async () => {
    const answer = await queries.payments(user, {});
    expect(answer).toMatchObject({ total: 4, siguiente_pagina: null, totales: { recibos: 4, valor: 175000, toneladas: 20, bultos: 100 } });
    expect(answer.recibos.map((r) => r.numero)).toEqual(["T3", "T2", "T9", "T1"]);
    expect(answer.recibos[0]).toEqual({
      numero: "T3",
      fecha: "2026-12-24",
      cotero: "Juan Cotero",
      placa: "TRN-084",
      remolque: null,
      vehiculo_particular: false,
      unidad: "bulto",
      cantidad: 100,
      tarifa: 500,
      valor: 50000,
      estado: "pendiente",
      liquidacion: null,
    });
    expect(answer.recibos[1]).toMatchObject({ placa: null, vehiculo_particular: true, estado: "liquidado", liquidacion: 4 });
    expect(answer.recibos[2]).toMatchObject({ unidad: "valor_fijo", cantidad: null, tarifa: null });
    expectNoSecrets(answer);
  });

  it("filters by dates, cotero name and status", async () => {
    const numbers = async (input: Parameters<typeof queries.payments>[1]) => (await queries.payments(user, input)).recibos.map((r) => r.numero);
    expect(await numbers({ desde: "2026-12-21", hasta: "2026-12-22" })).toEqual(["T2", "T9"]);
    expect(await numbers({ cotero: "pedro" })).toEqual(["T9"]);
    expect(await numbers({ estado: "pagado" })).toEqual(["T1"]);
  });

  it("never matches a cotero by cédula", async () => {
    expect((await queries.payments(user, { cotero: "1098765432" })).total).toBe(0);
  });

  it("refuses bad dates", async () => {
    await expect(queries.payments(user, { desde: "2026-02-31" })).rejects.toThrow(McpQueryError);
    await expect(queries.payments(user, { desde: "2026-12-26", hasta: "2026-12-01" })).rejects.toThrow(McpQueryError);
  });
});

describe("saldo_coteros", () => {
  it("adds what is still owed per cotero, the largest first, without the paid receipts", async () => {
    const answer = await queries.balances(user);
    expect(answer).toEqual({
      total_adeudado: 95000,
      coteros: [
        { cotero: "Juan Cotero", por_liquidar: 50000, liquidado_sin_pagar: 30000, total: 80000, recibos: 2 },
        { cotero: "Pedro Bulto", por_liquidar: 15000, liquidado_sin_pagar: 0, total: 15000, recibos: 1 },
      ],
    });
    expectNoSecrets(answer);
  });
});
