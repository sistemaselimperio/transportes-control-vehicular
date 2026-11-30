import { describe, expect, it } from "vitest";
import { bagTariffSchema, coteroPayUnitSchema, receiptDraftSchema } from "./cotero-schemas";

describe("receiptDraftSchema privateVehicle", () => {
  it("is false when the form leaves the field out", () => {
    expect(receiptDraftSchema.parse({}).privateVehicle).toBe(false);
  });

  it("reads the FormData strings", () => {
    expect(receiptDraftSchema.parse({ privateVehicle: "true" }).privateVehicle).toBe(true);
    expect(receiptDraftSchema.parse({ privateVehicle: "false" }).privateVehicle).toBe(false);
  });

  it("accepts a boolean from the batch", () => {
    expect(receiptDraftSchema.parse({ privateVehicle: true }).privateVehicle).toBe(true);
  });

  it("refuses anything else", () => {
    expect(() => receiptDraftSchema.parse({ privateVehicle: "yes" })).toThrow();
  });
});

describe("receiptDraftSchema payUnit and bags", () => {
  it("defaults to tons and no bags", () => {
    expect(receiptDraftSchema.parse({})).toMatchObject({ payUnit: "ton", bags: "" });
  });

  it("reads the unit and the bags as sent", () => {
    expect(receiptDraftSchema.parse({ payUnit: "bag", bags: "350 bultos" })).toMatchObject({ payUnit: "bag", bags: "350 bultos" });
  });

  it("refuses an unknown unit", () => {
    expect(() => receiptDraftSchema.parse({ payUnit: "kg" })).toThrow();
    expect(receiptDraftSchema.parse({ payUnit: "fixed" })).toMatchObject({ payUnit: "fixed" });
  });
});

describe("bagTariffSchema", () => {
  it("reads the date and the price per bag in pesos", () => {
    expect(bagTariffSchema.parse({ validFrom: "2026-07-01", pricePerBag: "$450" })).toEqual({ validFrom: "2026-07-01", pricePerBag: 450 });
  });

  it("refuses a missing or zero price", () => {
    expect(() => bagTariffSchema.parse({ validFrom: "2026-07-01", pricePerBag: "" })).toThrow(/por bulto/);
    expect(() => bagTariffSchema.parse({ validFrom: "2026-07-01", pricePerBag: "0" })).toThrow(/por bulto/);
  });
});

describe("coteroPayUnitSchema", () => {
  it("takes the cotero and the unit", () => {
    expect(coteroPayUnitSchema.parse({ coteroKey: "doc:1056507092", name: "Juan", payUnit: "bag" })).toEqual({
      coteroKey: "doc:1056507092",
      name: "Juan",
      document: "",
      payUnit: "bag",
    });
  });

  it("refuses an unknown unit or a missing cotero", () => {
    expect(() => coteroPayUnitSchema.parse({ coteroKey: "doc:1", name: "Juan", payUnit: "kg" })).toThrow();
    expect(() => coteroPayUnitSchema.parse({ coteroKey: "doc:1", name: "Juan", payUnit: "fixed" })).toThrow();
    expect(() => coteroPayUnitSchema.parse({ coteroKey: "", name: "Juan", payUnit: "ton" })).toThrow();
  });
});
