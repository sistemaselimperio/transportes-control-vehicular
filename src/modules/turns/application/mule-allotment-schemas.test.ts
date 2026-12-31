import { describe, expect, it } from "vitest";
import { assignMuleSchema } from "./mule-allotment-schemas";

const input = { vehicleId: "4", group: "maria", from: "2026-12-01", to: "2026-12-31" };

describe("assignMuleSchema", () => {
  it("takes up to 31 days", () => {
    expect(assignMuleSchema.parse(input)).toMatchObject({ vehicleId: 4, decisions: [] });
    expect(assignMuleSchema.safeParse({ ...input, to: "2027-01-01" }).success).toBe(false);
  });

  it("refuses a reversed range, an unknown group or an impossible date", () => {
    expect(assignMuleSchema.safeParse({ ...input, to: "2026-11-30" }).success).toBe(false);
    expect(assignMuleSchema.safeParse({ ...input, group: "combustible" }).success).toBe(false);
    expect(assignMuleSchema.safeParse({ ...input, from: "2026-02-31" }).success).toBe(false);
  });
});
