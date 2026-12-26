import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { fakeRepository, mcpUser } from "./fake-repository";
import { createHrMcpQueries, type HrEmployeeRow } from "./hr-mcp-queries";
import { allowedTools, McpQueryError } from "./mcp-access";
import { createMcpServer, type McpQueries } from "./mcp-server";

const ANA = "11111111-1111-4111-8111-111111111111";
const LUIS = "22222222-2222-4222-8222-222222222222";
const HR_TOOLS = ["empleados", "empleado", "vacaciones_empleado", "novedades_rrhh", "retiros", "resumen_rrhh", "documentos_rrhh"];

/** What a careless mapper would leak: every fake row carries it. */
const SECRETS = {
  cedula: "1234567890",
  bankName: "Banco Secreto",
  bankAccountNumber: "99887766554",
  email: "ana@secreto.test",
  phone: "3009998877",
  eps: "EpsSecreta",
  salary: "7654321",
  diagnosis: "Lumbalgia secreta",
  certificatePath: "certs/secreto.pdf",
  reason: "Motivo secreto",
  notes: "Nota secreta",
  destination: "Destino secreto",
  token: "tok-secreto-abc",
  content: "Contenido secreto",
  data: "Dato secreto",
  firma: "data:image/png;base64,SECRETA",
  logoPath: "logos/secreto.png",
  nit: "900123456-7",
};

const dirty = <T extends object>(row: T): T => ({ ...SECRETS, ...row });

function expectNoSecrets(json: string) {
  for (const [key, value] of Object.entries(SECRETS)) {
    expect(json).not.toContain(value);
    expect(json).not.toContain(`"${key}"`);
  }
}

const employee = (id: string, over: Partial<HrEmployeeRow> = {}): HrEmployeeRow =>
  dirty({
    id,
    fullName: "Ana Pérez",
    companyId: "c1",
    position: "Auxiliar",
    hireDate: "2025-01-02",
    contractStartDate: "2026-01-02",
    contractEndDate: "2027-01-01",
    contractType: "fijo",
    exitDate: null,
    status: "activo",
    ...over,
  });

const repository = fakeRepository({
  hr: {
    companies: [dirty({ id: "c1", name: "Transportes SAS" }), dirty({ id: "c2", name: "Otra Ltda" })],
    employees: [employee(ANA), employee(LUIS, { fullName: "Luis Gómez", companyId: "c2", status: "retirado", exitDate: "2026-11-30" })],
    absences: [
      dirty({ employeeId: ANA, category: "incapacidad", leaveType: null, year: null, startDate: "2026-12-07", endDate: "2026-12-09", days: null }),
      dirty({ employeeId: ANA, category: "vacaciones", leaveType: null, year: 2026, startDate: "2026-06-01", endDate: "2026-06-05", days: 5 }),
      dirty({ employeeId: ANA, category: "permiso", leaveType: "vacaciones", year: null, startDate: "2025-03-03", endDate: "2025-03-04", days: 2 }),
      dirty({ employeeId: LUIS, category: "licencia", leaveType: null, year: null, startDate: "2026-12-21", endDate: "2026-12-22", days: 2 }),
    ],
    entitlements: [{ id: "e1", employeeId: ANA, year: 2025, entitledDays: 12 }],
    terminations: [
      dirty({ employeeId: LUIS, type: "renuncia", exitDate: "2026-11-30" }),
      dirty({ employeeId: LUIS, type: "vencimiento", exitDate: "2025-02-01" }),
    ],
    documents: [
      dirty({ origin: "historial", kind: null, employeeName: "Ana Pérez", createdAt: new Date("2026-12-02T03:00:00Z"), updatedAt: new Date("2026-12-03T12:00:00Z"), signedAt: null }),
      dirty({ origin: "firma", kind: "dotacion", employeeName: "Luis Gómez", createdAt: new Date("2026-12-10T12:00:00Z"), updatedAt: null, signedAt: new Date("2026-12-11T12:00:00Z") }),
    ],
  },
});

const hr = createHrMcpQueries(repository, () => new Date("2026-12-26T15:00:00Z"));
const boss = mcpUser({ humanResources: true, role: "hr" });

const reads = (user: ReturnType<typeof mcpUser>) => [
  () => hr.employees(user, {}),
  () => hr.employee(user, { id: ANA }),
  () => hr.employeeVacations(user, { id: ANA }),
  () => hr.absences(user, { desde: "2026-12-01", hasta: "2026-12-31" }),
  () => hr.terminations(user, {}),
  () => hr.summary(user),
  () => hr.documents(user, {}),
];

describe("HR MCP queries", () => {
  it("are only for the holders of the HR flag, whatever their role", async () => {
    for (const role of ["superadmin", "admin", "hr"] as const) {
      const user = mcpUser({ role });
      expect(allowedTools(user).filter((n) => HR_TOOLS.includes(n))).toEqual([]);
      for (const read of reads(user)) await expect(read()).rejects.toThrow(ForbiddenError);
    }
    expect(allowedTools(boss)).toEqual(HR_TOOLS);
  });

  it("never answers a sensitive key or value", async () => {
    expectNoSecrets(JSON.stringify(await Promise.all(reads(boss).map((read) => read()))));
  });

  it("lists employees with their allowed fields only", async () => {
    expect(await hr.employees(boss, { buscar: "perez" })).toEqual({
      total: 1,
      pagina: 1,
      siguiente_pagina: null,
      empleados: [
        {
          id: ANA,
          nombre: "Ana Pérez",
          cargo: "Auxiliar",
          empresa: "Transportes SAS",
          estado: "activo",
          fecha_ingreso: "2025-01-02",
          fecha_retiro: null,
          contrato: { tipo: "fijo", inicio: "2026-01-02", fin: "2027-01-01" },
        },
      ],
    });
  });

  it("filters employees by company and status, never by cédula", async () => {
    expect((await hr.employees(boss, { empresa: "otra" })).empleados.map((e) => e.id)).toEqual([LUIS]);
    expect((await hr.employees(boss, { estado: "retirado" })).total).toBe(1);
    // A match would confirm the number.
    expect((await hr.employees(boss, { buscar: SECRETS.cedula })).total).toBe(0);
    await expect(hr.employees(boss, { estado: "otro" })).rejects.toThrow(McpQueryError);
  });

  it("answers one employee with vacations and this year's absences", async () => {
    const answer = await hr.employee(boss, { id: ANA });
    expect(answer.empleado.nombre).toBe("Ana Pérez");
    expect(answer.novedades_del_año).toEqual({ año: 2026, incapacidad: 1, permiso: 0, licencia: 0, vacaciones: 1 });
    expect(answer.vacaciones.tomados).toBe(5);
    expect(answer.vacaciones.disponibles).toBe(answer.vacaciones.causados - 5);
  });

  it("answers the vacation periods of an employee", async () => {
    const answer = await hr.employeeVacations(boss, { id: ANA });
    expect(answer.nombre).toBe("Ana Pérez");
    expect(answer.periodos).toEqual([{ año: 2026, inicio: "2026-06-01", fin: "2026-06-05", dias: 5 }]);
  });

  it("refuses an unknown or malformed employee id", async () => {
    await expect(hr.employee(boss, { id: "33333333-3333-4333-8333-333333333333" })).rejects.toThrow(McpQueryError);
    await expect(hr.employeeVacations(boss, { id: "abc" })).rejects.toThrow(McpQueryError);
  });

  it("lists the absences that overlap a range, with working days for incapacities", async () => {
    const range = { desde: "2026-12-01", hasta: "2026-12-31" };
    expect((await hr.absences(boss, range)).novedades).toEqual([
      { empleado_id: ANA, empleado: "Ana Pérez", tipo: "incapacidad", inicio: "2026-12-07", fin: "2026-12-09", dias: 3 },
      { empleado_id: LUIS, empleado: "Luis Gómez", tipo: "licencia", inicio: "2026-12-21", fin: "2026-12-22", dias: 2 },
    ]);
    expect((await hr.absences(boss, { ...range, tipo: "licencia" })).total).toBe(1);
  });

  it("refuses a range that is too long or backwards", async () => {
    await expect(hr.absences(boss, { desde: "2026-01-01", hasta: "2026-03-04" })).rejects.toThrow(McpQueryError);
    await expect(hr.absences(boss, { desde: "2026-12-02", hasta: "2026-12-01" })).rejects.toThrow(McpQueryError);
  });

  it("lists terminations as employee, date and type", async () => {
    expect((await hr.terminations(boss, { desde: "2026-01-01" })).retiros).toEqual([
      { empleado_id: LUIS, empleado: "Luis Gómez", fecha: "2026-11-30", tipo: "renuncia" },
    ]);
    expect((await hr.terminations(boss, {})).total).toBe(2);
  });

  it("counts the headcount by company and status", async () => {
    expect(await hr.summary(boss)).toEqual({
      activos: 1,
      retirados: 1,
      empresas: [
        { empresa: "Otra Ltda", activos: 0, retirados: 1 },
        { empresa: "Transportes SAS", activos: 1, retirados: 0 },
      ],
    });
  });

  it("lists document metadata, newest first", async () => {
    expect((await hr.documents(boss, {})).documentos).toEqual([
      { tipo: "dotacion", empleado: "Luis Gómez", creado: "2026-12-10", origen: "enviado_a_firma", editada: null, firmado: true },
      // 03:00 UTC is still the day before in Bogotá.
      { tipo: "texto", empleado: "Ana Pérez", creado: "2026-12-01", origen: "historial", editada: true, firmado: null },
    ]);
    expect((await hr.documents(boss, { buscar: "dotacion" })).total).toBe(1);
  });
});

describe("HR tools in the MCP server", () => {
  async function rpc(user: ReturnType<typeof mcpUser>, method: string, params: Record<string, unknown> = {}) {
    const handler = createMcpHandler(() => createMcpServer(user, { hr } as unknown as McpQueries));
    const response = await handler.fetch(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
    const body = await response.text();
    const data = body.split("\n").find((line) => line.startsWith("data:"));
    return JSON.parse(data ? data.slice(5) : body);
  }

  it("registers them only with the flag, as read-only", async () => {
    const tools = (await rpc(boss, "tools/list")).result.tools as Array<{ name: string; annotations: { readOnlyHint: boolean } }>;
    expect(tools.map((t) => t.name)).toEqual(HR_TOOLS);
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
    expect((await rpc(mcpUser(), "tools/list")).result.tools).toEqual([]);
  });

  it("answers every tool without sensitive data", async () => {
    const calls: Record<string, Record<string, unknown>> = {
      empleados: {},
      empleado: { id: ANA },
      vacaciones_empleado: { id: ANA },
      novedades_rrhh: { desde: "2026-12-01", hasta: "2026-12-31" },
      retiros: {},
      resumen_rrhh: {},
      documentos_rrhh: {},
    };
    for (const name of HR_TOOLS) {
      const { result } = await rpc(boss, "tools/call", { name, arguments: calls[name] });
      expect(result.isError).toBeFalsy();
      expectNoSecrets(result.content[0].text);
    }
  });
});
