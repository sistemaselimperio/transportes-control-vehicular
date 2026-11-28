import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { assertSafeXlsx, zipContents } from "./xlsx-guard";

async function workbook(rows: number, text = "x"): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Hoja1");
  for (let i = 0; i < rows; i++) sheet.addRow([`${text}${i}`, i]);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("zipContents", () => {
  it("adds up the uncompressed size of every entry of a real workbook", async () => {
    const bytes = await workbook(10);
    const contents = zipContents(bytes);
    expect(contents.entries).toBeGreaterThan(3);
    expect(contents.uncompressedBytes).toBeGreaterThan(bytes.length);
  });

  it("refuses bytes that are not a zip", () => {
    expect(() => zipContents(new TextEncoder().encode("not a zip at all"))).toThrow();
  });
});

describe("assertSafeXlsx", () => {
  it("lets a normal workbook through", async () => {
    const bytes = await workbook(10);
    expect(() => assertSafeXlsx(bytes)).not.toThrow();
  });

  it("refuses a workbook that would inflate past the limit (a zip bomb)", async () => {
    // Distinct but highly repetitive texts compress to almost nothing and inflate far beyond the file size.
    const bytes = await workbook(2_000, "A".repeat(2_000));
    expect(bytes.length).toBeLessThan(200_000);
    expect(() => assertSafeXlsx(bytes, { maxUncompressedBytes: 1_000_000 })).toThrow(/grande/);
  });
});
