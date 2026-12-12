import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildWorkbook, xlsxResponse, XLSX_MIME } from "./excel-workbook";

async function read(file: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file as unknown as ArrayBuffer);
  return workbook;
}

describe("buildWorkbook", () => {
  it("writes one sheet per spec with its blocks stacked", async () => {
    const file = await buildWorkbook([
      { name: "Empresa A", blocks: [{ title: "TÍTULO", header: ["a", "b"], rows: [["x", 2]] }, { title: "VACÍO", rows: [] }] },
      { name: "Empresa A", blocks: [{ rows: [["solo"]] }] },
    ]);
    const workbook = await read(file);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(["Empresa A", "Empresa A (2)"]);
    const sheet = workbook.getWorksheet("Empresa A")!;
    expect(sheet.getRow(1).getCell(1).value).toBe("TÍTULO");
    expect(sheet.getRow(2).values).toEqual([undefined, "a", "b"]);
    expect(sheet.getRow(3).values).toEqual([undefined, "x", 2]);
    expect(sheet.getRow(5).getCell(1).value).toBe("VACÍO");
    expect(sheet.getRow(6).getCell(1).value).toBe("Sin registros");
  });

  it("bolds the titles and headers", async () => {
    const workbook = await read(await buildWorkbook([{ name: "S", blocks: [{ title: "T", header: ["h"], rows: [["r"]] }] }]));
    const sheet = workbook.getWorksheet("S")!;
    expect(sheet.getRow(1).font?.bold).toBe(true);
    expect(sheet.getRow(2).font?.bold).toBe(true);
    expect(sheet.getRow(3).font?.bold).not.toBe(true);
  });
});

describe("xlsxResponse", () => {
  it("is an uncacheable attachment", () => {
    const response = xlsxResponse(Buffer.from("x"), "a.xlsx");
    expect(response.headers.get("Content-Type")).toBe(XLSX_MIME);
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="a.xlsx"');
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
