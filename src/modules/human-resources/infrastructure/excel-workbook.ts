/** Writes the sheets of the HR exports (`domain/sheet-blocks`) as an .xlsx with exceljs. */
import ExcelJS from "exceljs";
import { blocksToRows, columnWidths, safeSheetName, type SheetSpec } from "../domain/sheet-blocks";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function buildWorkbook(sheets: readonly SheetSpec[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const used = new Set<string>();
  for (const spec of sheets) {
    const sheet = workbook.addWorksheet(safeSheetName(spec.name, used));
    const rows = blocksToRows(spec.blocks);
    rows.forEach((cells) => sheet.addRow(cells));
    columnWidths(rows).forEach((width, i) => {
      sheet.getColumn(i + 1).width = width;
    });
    // Titles and headers stand out; the rows of a block are found by its position in the stack.
    let line = 0;
    spec.blocks.forEach((block, index) => {
      if (index > 0) line += 1;
      if (block.title) sheet.getRow(++line).font = { bold: true };
      if (block.header) {
        const header = sheet.getRow(++line);
        header.font = { bold: true };
        header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDEDED" } };
      }
      line += Math.max(1, block.rows.length);
    });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** A downloadable Excel answer. Never cached: it carries employee data. */
export function xlsxResponse(file: Buffer, fileName: string): Response {
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Length": String(file.length),
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
