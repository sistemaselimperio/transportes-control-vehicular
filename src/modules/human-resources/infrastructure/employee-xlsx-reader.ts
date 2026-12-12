import ExcelJS from "exceljs";
import { assertSafeXlsx } from "@/modules/import-export/infrastructure/xlsx-guard";
import type { Cell, SheetGrid } from "../domain/employee-import";

/** A sheet past this row is not an employee list: formatting can stretch a sheet to a million rows. */
const MAX_ROW = 20_000;

/** Flattens exceljs cell values (formulas, rich text, links) to plain cells. */
function plainCell(value: ExcelJS.CellValue): Cell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((p) => p.text).join("");
    if ("formula" in value || "sharedFormula" in value) {
      const result = (value as { result?: ExcelJS.CellValue }).result;
      return result === undefined ? null : plainCell(result);
    }
    if ("text" in value) return String(value.text);
  }
  return null;
}

/**
 * Every sheet of a workbook as a grid of cells. The grid keeps the sheet's rows and columns in place
 * (row `i` of the grid is row `i + 1` of the sheet), so a row number shown to the user is the one in Excel.
 */
export async function readEmployeeWorkbook(data: ArrayBuffer): Promise<SheetGrid[]> {
  const bytes = new Uint8Array(data);
  assertSafeXlsx(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  return workbook.worksheets.map((worksheet) => {
    const rows: Cell[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > MAX_ROW) throw new Error("La hoja tiene demasiadas filas.");
      while (rows.length < rowNumber - 1) rows.push([]);
      const cells: Cell[] = [];
      for (let c = 1; c <= row.cellCount; c++) cells.push(plainCell(row.getCell(c).value));
      rows.push(cells);
    });
    return { name: worksheet.name, rows };
  });
}
