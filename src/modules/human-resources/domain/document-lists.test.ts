import { describe, expect, it } from "vitest";
import { filterHistory, filterShared, groupTemplates, matchesTerm, pickableEmployees, pickableTemplates, sharedPrimaryAction, sharedState } from "./document-lists";

describe("matchesTerm", () => {
  it("matches every word, ignoring case and accents", () => {
    expect(matchesTerm("pérez luis", ["LUIS PEREZ", null])).toBe(true);
    expect(matchesTerm("luis gomez", ["LUIS PEREZ"])).toBe(false);
  });
  it("matches everything for an empty term", () => {
    expect(matchesTerm("   ", ["x"])).toBe(true);
  });
});

const t = (id: string, name: string, category: string, companyId: string | null = null) => ({ id, name, category, companyId });

describe("groupTemplates", () => {
  const list = [t("1", "Certificado B", "certificado"), t("2", "Contrato Z", "contrato"), t("3", "Contrato A", "contrato"), t("4", "Cosa", "retiro"), t("5", "Raro", "inventada")];

  it("groups by category in the order of the selector, then the legacy ones, with the names sorted", () => {
    const groups = groupTemplates(list, "");
    expect(groups.map((g) => g.label)).toEqual(["Contrato", "Certificado laboral", "inventada", "Retiro"]);
    expect(groups[0]!.items.map((i) => i.name)).toEqual(["Contrato A", "Contrato Z"]);
  });

  it("filters by name and drops the empty groups", () => {
    const groups = groupTemplates(list, "contrato z");
    expect(groups).toHaveLength(1);
    expect(groups[0]!.items.map((i) => i.id)).toEqual(["2"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(groupTemplates(list, "zzz")).toEqual([]);
  });
});

describe("filterHistory", () => {
  const rows = [
    { id: "1", templateName: "Contrato", employeeName: "LUIS PEREZ", employeeCedula: "1053" },
    { id: "2", templateName: "Carta", employeeName: "ANA RUIZ", employeeCedula: null },
  ];
  it("searches the document, the employee and the cédula", () => {
    expect(filterHistory(rows, "carta").map((r) => r.id)).toEqual(["2"]);
    expect(filterHistory(rows, "perez").map((r) => r.id)).toEqual(["1"]);
    expect(filterHistory(rows, "1053").map((r) => r.id)).toEqual(["1"]);
    expect(filterHistory(rows, "").map((r) => r.id)).toEqual(["1", "2"]);
  });
});

describe("shared documents", () => {
  const pending = { id: "p", employeeName: "A", kind: "dotacion", signedAt: null, expired: false };
  const expired = { id: "e", employeeName: "B", kind: "liquidacion", signedAt: null, expired: true };
  const signed = { id: "s", employeeName: "C", kind: "liquidacion", signedAt: "2026-01-02", expired: true };
  const all = [pending, expired, signed];

  it("derives the state; a signed link is signed even past its hour", () => {
    expect(sharedState(pending)).toBe("pending");
    expect(sharedState(expired)).toBe("expired");
    expect(sharedState(signed)).toBe("signed");
  });

  it("picks the visible action by state", () => {
    expect(sharedPrimaryAction("pending")).toBe("copy");
    expect(sharedPrimaryAction("expired")).toBe("renew");
    expect(sharedPrimaryAction("signed")).toBe("download");
  });

  it("filters: pending includes the expired ones", () => {
    expect(filterShared(all, "pendientes", "").map((s) => s.id)).toEqual(["p", "e"]);
    expect(filterShared(all, "firmadas", "").map((s) => s.id)).toEqual(["s"]);
    expect(filterShared(all, "todas", "").map((s) => s.id)).toEqual(["p", "e", "s"]);
  });

  it("searches the employee and the type label", () => {
    const label = (k: string) => (k === "dotacion" ? "entrega de dotación" : "liquidación");
    expect(filterShared(all, "todas", "b").map((s) => s.id)).toEqual(["e"]);
    expect(filterShared(all, "todas", "dotacion", label).map((s) => s.id)).toEqual(["p"]);
  });
});

describe("generator pickers", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const employees = [
    { id: "e1", fullName: "LUIS PEREZ", cedula: "100", companyId: A },
    { id: "e2", fullName: "ANA RUIZ", cedula: "200", companyId: B },
    { id: "e3", fullName: "SIN EMPRESA", cedula: "300", companyId: null },
  ];
  const templates = [t("t1", "Para A", "contrato", A), t("t2", "Para todas", "contrato", null), t("t3", "Para B", "contrato", B)];

  it("limits the employees to the company of the template, if it has one", () => {
    expect(pickableEmployees(employees, templates[0]!, "").map((e) => e.id)).toEqual(["e1"]);
    expect(pickableEmployees(employees, templates[1]!, "").map((e) => e.id)).toEqual(["e1", "e2", "e3"]);
    expect(pickableEmployees(employees, undefined, "").map((e) => e.id)).toEqual(["e1", "e2", "e3"]);
  });

  it("searches the employees by name or cédula", () => {
    expect(pickableEmployees(employees, undefined, "ruiz").map((e) => e.id)).toEqual(["e2"]);
    expect(pickableEmployees(employees, undefined, "300").map((e) => e.id)).toEqual(["e3"]);
  });

  it("limits the templates to those of everyone or of the company of the employee", () => {
    expect(pickableTemplates(templates, employees[0], "").map((x) => x.id)).toEqual(["t1", "t2"]);
    expect(pickableTemplates(templates, employees[2], "").map((x) => x.id)).toEqual(["t2"]);
    expect(pickableTemplates(templates, undefined, "").map((x) => x.id)).toEqual(["t1", "t2", "t3"]);
    expect(pickableTemplates(templates, undefined, "todas").map((x) => x.id)).toEqual(["t2"]);
  });

  it("is limited to 60 employees", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ id: `e${i}`, fullName: `N ${i}`, cedula: String(i), companyId: null }));
    expect(pickableEmployees(many, undefined, "")).toHaveLength(60);
  });
});
