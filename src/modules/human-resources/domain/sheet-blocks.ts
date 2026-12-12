/** The shape of the Excel exports: sheets made of stacked blocks (title, header, rows). Pure; `infrastructure/excel-workbook.ts` writes the file. */

export type Cell = string | number | null;

export interface SheetBlock {
  title?: string;
  header?: string[];
  rows: Cell[][];
}

export interface SheetSpec {
  name: string;
  blocks: SheetBlock[];
}

/** The blocks as rows of a sheet: a blank row between blocks and "Sin registros" under an empty one. */
export function blocksToRows(blocks: readonly SheetBlock[]): Cell[][] {
  const out: Cell[][] = [];
  blocks.forEach((block, index) => {
    if (index > 0) out.push([]);
    if (block.title) out.push([block.title]);
    if (block.header) out.push(block.header);
    if (block.rows.length === 0) out.push(["Sin registros"]);
    else out.push(...block.rows);
  });
  return out;
}

/** Characters per column: the longest cell plus a margin, between 10 and 46. */
export function columnWidths(rows: readonly (readonly Cell[])[]): number[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, i) => {
      widths[i] = Math.min(46, Math.max(widths[i] ?? 10, String(cell ?? "").length + 2));
    });
  }
  return Array.from(widths, (w) => w ?? 10);
}

/** A sheet name Excel accepts (no `\ / ? * [ ] :`, at most 31 characters) that is not in `used` yet; it is added to `used`. */
export function safeSheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Hoja";
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    const suffix = ` (${n++})`;
    candidate = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(candidate);
  return candidate;
}
