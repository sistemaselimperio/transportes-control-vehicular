import { describe, expect, it } from "vitest";

import {
  DOTACION_ITEMS,
  dotacionDefaults,
  dotacionFechaPartes,
  dotacionLogoPath,
  dotacionText,
  isDotacion,
  validateDotacion,
} from "./equipment-delivery";
import type { DocumentEmployee } from "./document-types";

const employee = {
  fullName: "Luis Fernando Pineda Moreno",
  cedula: "1053348102",
  position: "MOSTRADOR",
  companyId: "empresa-1",
} as DocumentEmployee;

const keyOf = (seccion: string, label: string) =>
  DOTACION_ITEMS.find((i) => i.seccion === seccion && i.label === label)!.key;

describe("isDotacion", () => {
  it("detects by category or by name", () => {
    expect(isDotacion({ category: "dotacion", name: "X" })).toBe(true);
    expect(isDotacion({ category: "otros", name: "Entrega de dotación" })).toBe(true);
    expect(isDotacion({ category: "otros", name: "Entrega de dotacion" })).toBe(true);
    expect(isDotacion({ category: "nomina", name: "Nómina" })).toBe(false);
  });
});

describe("DOTACION_ITEMS", () => {
  it("has a single section with 20 items split evenly in two columns", () => {
    expect(DOTACION_ITEMS.every((i) => i.seccion === "dotacion")).toBeTruthy();
    expect(DOTACION_ITEMS.length).toBe(20);
    expect(DOTACION_ITEMS.filter((i) => i.col === 0).length).toBe(10);
  });

  it("has unique keys", () => {
    const keys = DOTACION_ITEMS.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("uses the current format labels", () => {
    const labels = DOTACION_ITEMS.map((i) => i.label);
    expect(labels[0]).toBe("Camiseta Tipo Polo");
    expect(labels.includes("Barbuquejo")).toBeTruthy();
    expect(labels.includes("BATA")).toBe(false);
    expect(labels.includes("Casco")).toBe(false);
  });
});

describe("dotacionDefaults", () => {
  it("prefills employee data with nothing delivered", () => {
    const d = dotacionDefaults(employee);
    expect(d.nombre).toBe(employee.fullName);
    expect(d.cedula).toBe(employee.cedula);
    expect(d.cargo).toBe(employee.position);
    expect(d.proceso).toBe("");
    expect(d.entregados).toEqual([]);
    expect(d.empresaId).toBe("empresa-1");
    expect(d.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("validateDotacion", () => {
  it("requires at least one delivered item", () => {
    const d = dotacionDefaults(employee);
    expect(typeof validateDotacion(d)).toBe("string");
    expect(validateDotacion({ ...d, entregados: [keyOf("dotacion", "Camisa oxford")] })).toBe(null);
  });
});

describe("dotacionLogoPath", () => {
  const companies = [
    { id: "empresa-1", logoPath: "a/logo1.png" },
    { id: "empresa-2", logoPath: null },
  ];

  it("uses the logo of the selected company", () => {
    expect(dotacionLogoPath("empresa-1", companies)).toBe("a/logo1.png");
  });

  it("returns null without company, without logo or for unknown ids", () => {
    expect(dotacionLogoPath(null, companies)).toBe(null);
    expect(dotacionLogoPath("empresa-2", companies)).toBe(null);
    expect(dotacionLogoPath("otra", companies)).toBe(null);
  });
});

describe("dotacionFechaPartes", () => {
  it("splits an ISO date without leading zeros", () => {
    expect(dotacionFechaPartes("2026-04-30")).toEqual({ dd: "30", mm: "4", aaaa: "2026" });
    expect(dotacionFechaPartes("")).toEqual({ dd: "", mm: "", aaaa: "" });
  });
});

describe("dotacionText", () => {
  it("lists only the delivered items, in catalogue order", () => {
    const d = {
      ...dotacionDefaults(employee),
      fecha: "2026-04-30",
      entregados: [keyOf("dotacion", "Barbuquejo"), keyOf("dotacion", "Camiseta Tipo Polo")],
    };
    const text = dotacionText(d);
    expect(text).toMatch(/30\/4\/2026/);
    expect(text).toMatch(/LUIS FERNANDO PINEDA MORENO/);
    const order = ["DOTACION ENTREGADA:", "Camiseta Tipo Polo", "Barbuquejo"].map((l) =>
      text.indexOf(l),
    );
    expect(order.every((i) => i >= 0)).toBeTruthy();
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text.includes("Antifluido")).toBe(false);
  });
});
