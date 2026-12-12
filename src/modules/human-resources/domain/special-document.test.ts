import { describe, expect, it } from "vitest";

import { findSignableDoc, findSpecialDoc } from "./special-document";

const doc = (key: string, re: RegExp) => ({
  key,
  matches: (t: { category?: string | null; name?: string | null }) =>
    t.category === key || re.test(t.name ?? ""),
});

const docs = [doc("liquidacion", /liquidaci[oó]n/i), doc("nomina", /n[oó]mina/i)];

describe("findSpecialDoc", () => {
  it("returns the matching document type", () => {
    expect(findSpecialDoc(docs, { category: "nomina", name: "X" })?.key).toBe("nomina");
  });

  it("returns undefined for plain templates", () => {
    expect(findSpecialDoc(docs, { category: "certificado", name: "Certificado" })).toBe(undefined);
  });

  it("first registered type wins when several match", () => {
    const t = { category: "otros", name: "Liquidación de nómina" };
    expect(findSpecialDoc(docs, t)?.key).toBe("liquidacion");
  });
});

describe("findSignableDoc", () => {
  const signable = [
    { key: "liquidacion", share: {} },
    { key: "nomina" },
    { key: "dotacion", share: {} },
  ];

  it("finds a signable document by its stored kind", () => {
    expect(findSignableDoc(signable, "dotacion")?.key).toBe("dotacion");
  });

  it("ignores documents that cannot be signed", () => {
    expect(findSignableDoc(signable, "nomina")).toBe(undefined);
  });

  it("returns undefined for unknown kinds", () => {
    expect(findSignableDoc(signable, "contrato")).toBe(undefined);
  });
});
