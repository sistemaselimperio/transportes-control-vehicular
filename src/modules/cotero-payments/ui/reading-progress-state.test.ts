import { describe, expect, it } from "vitest";
import { readingFraction, startReading, updateFile, type ReadingState } from "./reading-progress-state";

const two = (): ReadingState => startReading(["a.pdf", "b.jpg"]);

describe("reading progress", () => {
  it("starts preparing with every file pending and nothing done", () => {
    const state = two();
    expect(state.step).toBe("prepare");
    expect(state.files.map((f) => f.status)).toEqual(["pending", "pending"]);
    expect(readingFraction(state)).toBe(0);
  });

  it("updates one file without touching the others", () => {
    const state = updateFile(two(), 1, { status: "uploading" });
    expect(state.files[0].status).toBe("pending");
    expect(state.files[1].status).toBe("uploading");
  });

  it("advances page by page while a file is read", () => {
    const base = updateFile(two(), 0, { status: "reading", page: 1, pages: 4 });
    const later = updateFile(base, 0, { page: 3 });
    expect(readingFraction(later)).toBeGreaterThan(readingFraction(base));
    expect(readingFraction(later)).toBeLessThan(0.5);
  });

  it("counts finished files whatever their outcome", () => {
    let state = updateFile(two(), 0, { status: "done", found: 3 });
    state = updateFile(state, 1, { status: "failed" });
    expect(readingFraction({ ...state, step: "read" })).toBeCloseTo(0.95);
  });

  it("is complete while the receipt numbers are checked", () => {
    expect(readingFraction({ ...two(), step: "check" })).toBe(1);
  });

  it("totals the receipts found so far", () => {
    let state = updateFile(two(), 0, { status: "done", found: 3 });
    state = updateFile(state, 1, { status: "reading", page: 1, pages: 1, found: 2 });
    expect(state.files.reduce((n, f) => n + f.found, 0)).toBe(5);
  });
});
