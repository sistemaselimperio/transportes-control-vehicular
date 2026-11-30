import { describe, expect, it } from "vitest";
import { receiptDraftSchema } from "./cotero-schemas";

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
