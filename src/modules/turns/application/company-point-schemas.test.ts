import { describe, expect, it } from "vitest";
import { newPointSchema, pointInfoSchema, pointTargetSchema, updatePointSchema } from "./company-point-schemas";

const LONG = "https://www.google.com/maps/@5.5353,-73.3678,17z";
const UUID = "11111111-1111-4111-8111-111111111111";

describe("pointInfoSchema", () => {
  it("trims the address and treats blank as none", () => {
    expect(pointInfoSchema.parse({ address: "  Km 3  ", mapsUrl: "" })).toEqual({ address: "Km 3", mapsUrl: null, latitude: null, longitude: null });
    expect(pointInfoSchema.parse({})).toEqual({ address: null, mapsUrl: null, latitude: null, longitude: null });
  });
  it("reads the coordinates a Maps link carries", () => {
    expect(pointInfoSchema.parse({ address: "", mapsUrl: LONG })).toEqual({ address: null, mapsUrl: LONG, latitude: 5.5353, longitude: -73.3678 });
  });
  it("keeps a short link without coordinates (the command expands it)", () => {
    expect(pointInfoSchema.parse({ mapsUrl: "https://maps.app.goo.gl/abc" })).toMatchObject({ mapsUrl: "https://maps.app.goo.gl/abc", latitude: null, longitude: null });
  });
  it("refuses a link that is not from Google Maps", () => {
    expect(pointInfoSchema.safeParse({ mapsUrl: "https://example.com/x" }).success).toBe(false);
    expect(pointInfoSchema.safeParse({ mapsUrl: "javascript:alert(1)" }).success).toBe(false);
  });
  it("caps the address", () => {
    expect(pointInfoSchema.safeParse({ address: "x".repeat(201) }).success).toBe(false);
    expect(pointInfoSchema.safeParse({ address: "x".repeat(200) }).success).toBe(true);
  });
});

describe("newPointSchema", () => {
  it("normalizes the code and requires a name", () => {
    expect(newPointSchema.parse({ code: " bod ", name: "  Bodega   norte " })).toMatchObject({ code: "BOD", name: "Bodega norte" });
    expect(newPointSchema.safeParse({ code: "BOD", name: "  " }).success).toBe(false);
    expect(newPointSchema.safeParse({ code: "", name: "Bodega" }).success).toBe(false);
    expect(newPointSchema.safeParse({ code: "B O D", name: "Bodega" }).success).toBe(false);
  });
  it("caps the name", () => {
    expect(newPointSchema.safeParse({ code: "BOD", name: "x".repeat(81) }).success).toBe(false);
  });
  it("takes the info too", () => {
    expect(newPointSchema.parse({ code: "BOD", name: "Bodega", address: "Calle 1", mapsUrl: LONG })).toMatchObject({ address: "Calle 1", latitude: 5.5353 });
  });
});

describe("updatePointSchema", () => {
  it("takes the info and an optional name", () => {
    expect(updatePointSchema.parse({ address: "Calle 1" })).toMatchObject({ address: "Calle 1", name: undefined });
    expect(updatePointSchema.parse({ address: "", name: "  Nuevo  " })).toMatchObject({ name: "Nuevo" });
  });
  it("refuses a blank name when one is given", () => {
    expect(updatePointSchema.safeParse({ name: "   " }).success).toBe(false);
  });
});

describe("pointTargetSchema", () => {
  it("is a row id or the uuid of a public punto", () => {
    expect(pointTargetSchema.parse({ id: 4 })).toEqual({ id: 4 });
    expect(pointTargetSchema.parse({ puntoId: UUID })).toEqual({ puntoId: UUID });
  });
  it("refuses anything else", () => {
    expect(pointTargetSchema.safeParse({}).success).toBe(false);
    expect(pointTargetSchema.safeParse({ id: 0 }).success).toBe(false);
    expect(pointTargetSchema.safeParse({ puntoId: "nope" }).success).toBe(false);
  });
});
