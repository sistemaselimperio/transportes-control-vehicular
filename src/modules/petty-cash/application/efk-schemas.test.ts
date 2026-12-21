import { describe, expect, it } from "vitest";
import { efkSyncBodySchema } from "./efk-schemas";

const item = (over: Record<string, unknown> = {}) => ({
  number: "0000003659",
  date: "2026-12-19",
  nit: "74439231",
  value: 48_000,
  detail: "SKI-298 BARADA,CALIBRADA LLANTA SDL-959",
  annulled: false,
  recordedAt: "2026-12-21T11:18:57",
  ...over,
});

const parse = (efks: unknown[]) => efkSyncBodySchema.safeParse({ efks });

describe("efkSyncBodySchema", () => {
  it("accepts a header and reads a recording time without offset as Bogotá time", () => {
    const result = parse([item()]);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.efks[0].recordedAt?.toISOString()).toBe("2026-12-21T16:18:57.000Z");
  });

  it("respects an explicit offset or Z", () => {
    const z = parse([item({ recordedAt: "2026-12-21T16:18:57Z" })]);
    const off = parse([item({ recordedAt: "2026-12-21T11:18:57-05:00" })]);
    for (const r of [z, off]) {
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.efks[0].recordedAt?.toISOString()).toBe("2026-12-21T16:18:57.000Z");
    }
  });

  it("makes the recording time optional", () => {
    const withoutIt = Object.fromEntries(Object.entries(item()).filter(([key]) => key !== "recordedAt"));
    for (const body of [withoutIt, item({ recordedAt: null })]) {
      const r = parse([body]);
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.efks[0].recordedAt).toBeNull();
    }
  });

  it("accepts an empty list", () => {
    expect(parse([]).success).toBe(true);
  });

  it("refuses more than 500 items", () => {
    expect(parse(Array.from({ length: 500 }, (_, i) => item({ number: String(i + 1) }))).success).toBe(true);
    expect(parse(Array.from({ length: 501 }, (_, i) => item({ number: String(i + 1) }))).success).toBe(false);
  });

  it.each([
    ["a missing number", { number: undefined }],
    ["a non-numeric number", { number: "EFK-1" }],
    ["a malformed date", { date: "19/12/2026" }],
    ["an impossible date", { date: "2026-02-31" }],
    ["a NIT without digits", { nit: "abc" }],
    ["a negative value", { value: -1 }],
    ["a fractional value", { value: 10.5 }],
    ["a value given as text", { value: "48000" }],
    ["a detail that is too long", { detail: "x".repeat(1001) }],
    ["annulled that is not a boolean", { annulled: "no" }],
    ["a recording time that is not a date", { recordedAt: "ayer" }],
  ])("refuses %s", (_label, over) => {
    expect(parse([item(over)]).success).toBe(false);
  });

  it("refuses a body without the list", () => {
    expect(efkSyncBodySchema.safeParse({}).success).toBe(false);
    expect(efkSyncBodySchema.safeParse(null).success).toBe(false);
  });
});
