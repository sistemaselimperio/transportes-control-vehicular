import { describe, expect, it } from "vitest";
import {
  isUuid,
  mapsStatus,
  matchPointByRemission,
  mergePoints,
  normalizePointCode,
  pointLabel,
  remissionSeries,
  type PublicPunto,
  type StoredPoint,
} from "./company-point";

const punto = (over: Partial<PublicPunto> & { id: string }): PublicPunto => ({
  nombre: "CUB — Cucaita",
  codigo: "CUB",
  esInterna: false,
  ...over,
});

const stored = (over: Partial<StoredPoint> & { id: number }): StoredPoint => ({
  puntoId: null,
  code: null,
  name: null,
  address: null,
  mapsUrl: null,
  latitude: null,
  longitude: null,
  ...over,
});

describe("normalizePointCode", () => {
  it("trims and upper-cases", () => {
    expect(normalizePointCode("  cub ")).toBe("CUB");
    expect(normalizePointCode("pt-2")).toBe("PT-2");
  });
  it("is null when blank or not made of letters, digits and dashes", () => {
    expect(normalizePointCode("   ")).toBeNull();
    expect(normalizePointCode("")).toBeNull();
    expect(normalizePointCode("C U B")).toBeNull();
    expect(normalizePointCode("CUB!")).toBeNull();
  });
  it("refuses a code that is too long", () => {
    expect(normalizePointCode("A".repeat(21))).toBeNull();
    expect(normalizePointCode("A".repeat(20))).toBe("A".repeat(20));
  });
});

describe("pointLabel", () => {
  it("is the public name when the point is linked", () => {
    expect(pointLabel({ punto: punto({ id: "u1" }), code: "CUB", name: null })).toBe("CUB — Cucaita");
  });
  it("is code and name for an own point", () => {
    expect(pointLabel({ punto: null, code: "BOD", name: "Bodega norte" })).toBe("BOD — Bodega norte");
  });
  it("falls back to the code, then to a placeholder", () => {
    expect(pointLabel({ punto: null, code: "BOD", name: null })).toBe("BOD");
    expect(pointLabel({ punto: null, code: null, name: null })).toBe("Punto sin nombre");
  });
});

describe("mergePoints", () => {
  const publics = [punto({ id: "u2", nombre: "ZIP — Zipaquirá", codigo: "ZIP", esInterna: true }), punto({ id: "u1" })];

  it("lists every public punto, with its stored info when it has a row", () => {
    const rows = mergePoints(publics, [stored({ id: 7, puntoId: "u1", code: "CUB", address: "Vereda X", mapsUrl: "https://maps.app.goo.gl/a" })]);
    expect(rows.map((r) => r.label)).toEqual(["CUB — Cucaita", "ZIP — Zipaquirá"]);
    expect(rows[0]).toMatchObject({ key: "punto:u1", id: 7, puntoId: "u1", code: "CUB", address: "Vereda X", mapsUrl: "https://maps.app.goo.gl/a", own: false, isInternal: false });
    expect(rows[1]).toMatchObject({ key: "punto:u2", id: null, address: null, isInternal: true });
  });

  it("adds the own points and sorts everything by label", () => {
    const rows = mergePoints([punto({ id: "u1" })], [stored({ id: 9, code: "ALM", name: "Almacén" })]);
    expect(rows.map((r) => [r.key, r.label, r.own])).toEqual([
      ["own:9", "ALM — Almacén", true],
      ["punto:u1", "CUB — Cucaita", false],
    ]);
  });

  it("hides a stored link whose public punto is gone (or inactive)", () => {
    const rows = mergePoints([], [stored({ id: 7, puntoId: "gone", code: "OLD" })]);
    expect(rows).toEqual([]);
  });

  it("takes the live code of the public punto over the stored copy", () => {
    const rows = mergePoints([punto({ id: "u1", codigo: "CU2" })], [stored({ id: 7, puntoId: "u1", code: "CUB" })]);
    expect(rows[0].code).toBe("CU2");
  });
});

describe("remissionSeries", () => {
  it("is the letters before the dash of the normalized number", () => {
    expect(remissionSeries("CUB-550")).toBe("CUB");
    expect(remissionSeries("rm3 38704")).toBe("RM3");
    expect(remissionSeries(" cem - 320 ")).toBe("CEM");
  });
  it("is null without a series", () => {
    expect(remissionSeries("550")).toBeNull();
    expect(remissionSeries("")).toBeNull();
    expect(remissionSeries("???")).toBeNull();
  });
});

describe("matchPointByRemission", () => {
  const rows = mergePoints([punto({ id: "u1" }), punto({ id: "u2", nombre: "ZIP — Zipaquirá", codigo: "ZIP" })], [stored({ id: 9, code: "ALM", name: "Almacén" })]);

  it("matches the series against the point codes, ignoring case", () => {
    expect(matchPointByRemission("CUB-550", rows)?.key).toBe("punto:u1");
    expect(matchPointByRemission("zip-12", rows)?.key).toBe("punto:u2");
    expect(matchPointByRemission("alm 7", rows)?.key).toBe("own:9");
  });
  it("is null when no point has that code or the number has no series", () => {
    expect(matchPointByRemission("CEM-320", rows)).toBeNull();
    expect(matchPointByRemission("550", rows)).toBeNull();
    expect(matchPointByRemission("", rows)).toBeNull();
  });
  it("is null when two points share the code (never guess)", () => {
    const twins = mergePoints([punto({ id: "u1" }), punto({ id: "u3", nombre: "CUB — Otro", codigo: "cub" })], []);
    expect(matchPointByRemission("CUB-1", twins)).toBeNull();
  });
});

describe("mapsStatus", () => {
  const row = { mapsUrl: null, latitude: null, longitude: null };
  it("says whether the point opens exactly, by a link, or not at all", () => {
    expect(mapsStatus({ ...row, latitude: 5.5, longitude: -73.3, mapsUrl: "https://maps.app.goo.gl/a" })).toBe("coordinates");
    expect(mapsStatus({ ...row, mapsUrl: "https://maps.app.goo.gl/a" })).toBe("link");
    expect(mapsStatus(row)).toBe("none");
  });
});

describe("isUuid", () => {
  it("recognizes the ids of public.puntos", () => {
    expect(isUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isUuid("ABCDEF12-1111-4111-8111-111111111111")).toBe(true);
    expect(isUuid("nope")).toBe(false);
    expect(isUuid("")).toBe(false);
  });
});
