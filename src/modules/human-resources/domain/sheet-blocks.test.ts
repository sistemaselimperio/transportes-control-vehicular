import { describe, expect, it } from "vitest";
import { blocksToRows, columnWidths, safeSheetName } from "./sheet-blocks";

describe("blocksToRows", () => {
  it("stacks the blocks with a blank row between them, titles first and headers next", () => {
    const rows = blocksToRows([
      { title: "A", header: ["x", "y"], rows: [[1, "b"]] },
      { title: "B", rows: [] },
    ]);
    expect(rows).toEqual([["A"], ["x", "y"], [1, "b"], [], ["B"], ["Sin registros"]]);
  });

  it("writes a block without title or header as plain rows", () => {
    expect(blocksToRows([{ rows: [["a"], ["b"]] }])).toEqual([["a"], ["b"]]);
  });
});

describe("columnWidths", () => {
  it("fits the longest cell with a margin, within 10 and 46 characters", () => {
    const widths = columnWidths([["a", "x".repeat(20)], ["b".repeat(100), null]]);
    expect(widths).toEqual([46, 22]);
    expect(columnWidths([["a"]])).toEqual([10]);
  });
});

describe("safeSheetName", () => {
  it("drops the characters Excel forbids and caps the length at 31", () => {
    expect(safeSheetName("A/B\\C?D*E[F]G:H", new Set())).toBe("A B C D E F G H");
    expect(safeSheetName("x".repeat(40), new Set())).toHaveLength(31);
  });

  it("falls back to a name for an empty one", () => {
    expect(safeSheetName("  ", new Set())).toBe("Hoja");
  });

  it("numbers the repeated names", () => {
    const used = new Set<string>();
    expect(safeSheetName("Empresa", used)).toBe("Empresa");
    expect(safeSheetName("Empresa", used)).toBe("Empresa (2)");
    expect(safeSheetName("Empresa", used)).toBe("Empresa (3)");
  });

  it("keeps a numbered long name within 31 characters", () => {
    const used = new Set<string>();
    const long = "y".repeat(31);
    safeSheetName(long, used);
    expect(safeSheetName(long, used)).toHaveLength(31);
  });
});
