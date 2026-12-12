import { describe, expect, it } from "vitest";
import { mapDocumentTemplateRow, mapGeneratedDocumentRow, mapSharedDocumentRow } from "./hr-import";

describe("mapDocumentTemplateRow", () => {
  it("maps a template keeping its id and every legacy column", () => {
    expect(
      mapDocumentTemplateRow({
        id: "t1", name: "Contrato", category: "contrato", description: "Varía", file_path: null, body: "Texto", company_id: "c1",
        created_at: "2026-08-22T03:53:13.040579+00:00", updated_at: "2026-09-01T10:00:00+00:00",
      }),
    ).toEqual({
      id: "t1", name: "Contrato", category: "contrato", description: "Varía", filePath: null, body: "Texto", companyId: "c1",
      createdAt: new Date("2026-08-22T03:53:13.040Z"), updatedAt: new Date("2026-09-01T10:00:00Z"),
    });
  });
  it("uses the column defaults for what the export lacks", () => {
    const row = mapDocumentTemplateRow({ id: "t2", name: "X", created_at: "2026-08-22T03:53:13+00:00", updated_at: "2026-08-22T03:53:13+00:00" });
    expect(row).toMatchObject({ category: "general", body: "", companyId: null, description: null, filePath: null });
  });
});

describe("mapGeneratedDocumentRow", () => {
  it("maps a history row keeping its links", () => {
    expect(
      mapGeneratedDocumentRow({
        id: "g1", template_id: "t1", template_name: "Contrato", employee_id: "e1", employee_name: "ANA", company_name: "Fabian Páez",
        content: "Texto", created_at: "2026-09-08T15:52:41.404627+00:00",
      }),
    ).toEqual({
      id: "g1", templateId: "t1", templateName: "Contrato", employeeId: "e1", employeeName: "ANA", companyName: "Fabian Páez",
      content: "Texto", createdAt: new Date("2026-09-08T15:52:41.404Z"),
    });
  });
  it("keeps the rows whose template or employee was deleted", () => {
    const row = mapGeneratedDocumentRow({ id: "g2", template_id: null, template_name: "T", employee_id: null, employee_name: "E", company_name: null, content: "c", created_at: "2026-09-08T15:52:41+00:00" });
    expect(row.templateId).toBeNull();
    expect(row.employeeId).toBeNull();
    expect(row.companyName).toBeNull();
  });
});

describe("mapSharedDocumentRow", () => {
  const base = {
    id: "s1", token: "2e60ce88-cc72-4152-be34-73f04a46d57b", employee_id: "e1", employee_name: "ANA", logo_path: "c1/logo.png",
    firma: null, signed_at: null, created_by: "2e60ce88-cc72-4152-be34-73f04a46d57b", created_at: "2026-11-04T21:49:49.025425+00:00",
  };

  it("keeps the id and the token so the links already sent keep working, and drops the legacy author", () => {
    const row = mapSharedDocumentRow({ ...base, kind: "descuento_vacaciones", data: { input: { a: 1 } } });
    expect(row.id).toBe("s1");
    expect(row.token).toBe("2e60ce88-cc72-4152-be34-73f04a46d57b");
    expect(row.createdBy).toBeNull();
    expect(row.logoPath).toBe("c1/logo.png");
    expect(row.createdAt).toEqual(new Date("2026-11-04T21:49:49.025Z"));
  });
  it("takes the kind from data.__kind when it is there and strips it", () => {
    const row = mapSharedDocumentRow({ ...base, kind: "liquidacion", data: { __kind: "dotacion", input: { a: 1 } } });
    expect(row.kind).toBe("dotacion");
    expect(row.data).toEqual({ input: { a: 1 } });
  });
  it("takes the kind column when data has no __kind", () => {
    const row = mapSharedDocumentRow({ ...base, kind: "dias_no_laborados", data: { input: {} } });
    expect(row.kind).toBe("dias_no_laborados");
  });
  it("defaults to a liquidation", () => {
    expect(mapSharedDocumentRow({ ...base, data: { input: {} } }).kind).toBe("liquidacion");
  });
  it("keeps the signature and the signing time of a signed link", () => {
    const row = mapSharedDocumentRow({ ...base, kind: "liquidacion", data: { input: {} }, firma: "data:image/png;base64,AAAA", signed_at: "2026-11-05T10:00:00+00:00" });
    expect(row.firma).toBe("data:image/png;base64,AAAA");
    expect(row.signedAt).toEqual(new Date("2026-11-05T10:00:00Z"));
  });
  it("refuses a row without token or without data", () => {
    expect(() => mapSharedDocumentRow({ ...base, token: undefined, data: {} })).toThrow(/token/);
    expect(() => mapSharedDocumentRow({ ...base, data: null })).toThrow(/data/);
  });
});
