import { describe, expect, it } from "vitest";
import { shouldSaveBandwidth } from "./connection";

describe("shouldSaveBandwidth", () => {
  it("allows media when the browser reports nothing", () => {
    expect(shouldSaveBandwidth(undefined)).toBe(false);
    expect(shouldSaveBandwidth({})).toBe(false);
  });

  it("respects the data saver on a fast connection", () => {
    expect(shouldSaveBandwidth({ saveData: true, effectiveType: "4g" })).toBe(true);
  });

  it.each(["slow-2g", "2g"])("saves on %s", (effectiveType) => {
    expect(shouldSaveBandwidth({ effectiveType })).toBe(true);
  });

  it.each(["3g", "4g"])("allows media on %s, which a distant server can report on a good connection", (effectiveType) => {
    expect(shouldSaveBandwidth({ saveData: false, effectiveType })).toBe(false);
  });
});
