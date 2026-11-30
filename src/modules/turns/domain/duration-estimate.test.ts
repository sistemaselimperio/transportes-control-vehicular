import { describe, expect, it } from "vitest";
import { DEFAULT_DURATION_MINUTES, estimateDurationMinutes, type TripRecord } from "./duration-estimate";

const trip = (destination: string, minutes: number, dayOffset = 0, over: Partial<TripRecord> = {}): TripRecord => {
  const departedAt = new Date(Date.UTC(2026, 10, 1 + dayOffset, 13, 0));
  return { destination, status: "cumplido", departedAt, arrivedAt: new Date(departedAt.getTime() + minutes * 60_000), ...over };
};

describe("estimateDurationMinutes", () => {
  it("defaults to two hours without history", () => {
    expect(DEFAULT_DURATION_MINUTES).toBe(120);
    expect(estimateDurationMinutes("Chiquinquirá", [])).toBe(120);
  });
  it("defaults when the history is of other addresses", () => {
    expect(estimateDurationMinutes("Chiquinquirá", [trip("Tunja", 300)])).toBe(120);
  });
  it("is the median of the trips to the same address, compared normalized", () => {
    const history = [trip("chiquinquira", 60, 0), trip("CHIQUINQUIRÁ ", 90, 1), trip("Chiquinquirá", 300, 2)];
    expect(estimateDurationMinutes("Chiquinquirá", history)).toBe(90);
  });
  it("averages the two middle values of an even count, rounded", () => {
    expect(estimateDurationMinutes("A", [trip("A", 60, 0), trip("A", 91, 1)])).toBe(76);
  });
  it("uses only the last five by arrival", () => {
    const history = [
      trip("A", 600, 0),
      trip("A", 600, 1),
      trip("A", 30, 2),
      trip("A", 40, 3),
      trip("A", 50, 4),
      trip("A", 60, 5),
      trip("A", 70, 6),
    ];
    expect(estimateDurationMinutes("A", history)).toBe(50);
  });
  it("ignores trips that were not fulfilled or are incomplete or inverted", () => {
    const history = [
      trip("A", 45, 0),
      trip("A", 500, 1, { status: "no_cumplido" }),
      trip("A", 500, 2, { departedAt: null }),
      trip("A", 500, 3, { arrivedAt: null }),
      trip("A", -30, 4),
      trip("A", 0, 5),
    ];
    expect(estimateDurationMinutes("A", history)).toBe(45);
  });
  it("does not depend on the order of the history", () => {
    const history = [trip("A", 30, 0), trip("A", 40, 1), trip("A", 50, 2), trip("A", 60, 3), trip("A", 70, 4), trip("A", 999, -10)];
    expect(estimateDurationMinutes("A", [...history].reverse())).toBe(estimateDurationMinutes("A", history));
    expect(estimateDurationMinutes("A", history)).toBe(50);
  });
});
