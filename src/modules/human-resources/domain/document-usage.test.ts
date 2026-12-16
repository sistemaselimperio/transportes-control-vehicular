import { describe, expect, it } from "vitest";
import { sortByUsage, templateUsage } from "./document-usage";

const liq = { id: "t1", name: "Liquidación", category: "retiro" };
const cert = { id: "t2", name: "Certificado laboral", category: "contrato" };
const unused = { id: "t3", name: "Formato de retiro", category: "retiro" };

describe("templateUsage", () => {
  it("counts the PDFs of each template and the links shared of its special kind, with the last day", () => {
    const usage = templateUsage(
      [liq, cert, unused],
      [
        { templateId: "t1", createdAt: "2026-12-01" },
        { templateId: "t2", createdAt: "2026-09-30" },
        { templateId: "t2", createdAt: "2026-09-02" },
        { templateId: null, createdAt: "2026-12-20" },
      ],
      [{ kind: "liquidacion", createdAt: "2026-12-15" }],
    );
    expect(usage.get("t1")).toEqual({ count: 2, lastUsed: "2026-12-15" });
    expect(usage.get("t2")).toEqual({ count: 2, lastUsed: "2026-09-30" });
    expect(usage.get("t3")).toEqual({ count: 0, lastUsed: null });
  });
});

describe("sortByUsage", () => {
  it("puts the most used first, then the most recent, then by name; unused last by name", () => {
    const usage = new Map([
      ["a", { count: 2, lastUsed: "2026-01-01" }],
      ["b", { count: 2, lastUsed: "2026-05-01" }],
      ["c", { count: 0, lastUsed: null }],
      ["d", { count: 0, lastUsed: null }],
    ]);
    const rows = [{ id: "d", name: "Zeta" }, { id: "c", name: "Alfa" }, { id: "a", name: "Uno" }, { id: "b", name: "Dos" }];
    expect(sortByUsage(rows, usage).map((r) => r.id)).toEqual(["b", "a", "c", "d"]);
  });
});
