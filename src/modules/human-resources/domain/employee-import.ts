/**
 * Reading of the Excel files with employee data, ported from the legacy HR app. Pure: the workbook is
 * read into grids of cells by the infrastructure; this turns them into normalized rows and warnings.
 * The cédula is the unique key: an existing one is updated, a new one is created.
 */
import { searchKey } from "@/modules/shared/domain/search-key";

/** A cell as the workbook reader flattens it. */
export type Cell = string | number | boolean | Date | null;

export interface SheetGrid {
  name: string;
  /** Row `i` of the grid is row `i + 1` of the sheet, so the row numbers shown are the ones in Excel. */
  rows: ReadonlyArray<ReadonlyArray<Cell | undefined>>;
}

export interface ParsedEmployeeRow {
  sheet: string;
  rowNumber: number;
  cedula: string;
  firstName: string | null;
  lastName: string | null;
  fullName: string;
  position: string | null;
  workLocation: string | null;
  municipality: string | null;
  phone: string | null;
  landline: string | null;
  email: string | null;
  hireDate: string | null;
  contractEndDate: string | null;
  /** Null when the file says nothing about it (no type column text and no end date). */
  contractType: "fijo" | "indefinido" | null;
  exitDate: string | null;
  /** Null when the file says nothing about it (no Estado text and no exit date). */
  status: "activo" | "retirado" | null;
  folderNumber: string | null;
}

export interface ImportIssue {
  sheet: string;
  rowNumber: number;
  message: string;
}

export interface ParseResult {
  rows: ParsedEmployeeRow[];
  issues: ImportIssue[];
  /** Labels of the columns found / not found. */
  detected: string[];
  missing: string[];
  /** Sheets that had a Cédula header. */
  sheets: string[];
}

export const FIELD_LABELS = {
  folderNumber: "N° Carpeta",
  cedula: "Cédula",
  lastName: "Apellidos",
  firstName: "Nombres",
  position: "Cargo",
  workLocation: "Lugar de Trabajo",
  municipality: "Municipio",
  phone: "Celular",
  landline: "Teléfono",
  email: "Email",
  hireDate: "Fecha de Ingreso",
  contractEndDate: "Fin de Contrato",
  contractType: "Tipo Contrato",
  exitDate: "Fecha de Salida",
  status: "Estado",
} as const;

type FieldKey = keyof typeof FIELD_LABELS;

/** Accepted header names, already reduced with `normalize` (lowercase letters and digits only). */
const FIELD_ALIASES: Record<FieldKey, string[]> = {
  folderNumber: ["ncarpeta", "carpeta", "nocarpeta", "numerocarpeta"],
  cedula: ["cedula", "cc", "documento", "identificacion", "nodocumento"],
  lastName: ["apellidos", "apellido"],
  firstName: ["nombres", "nombre"],
  position: ["cargo", "puesto"],
  workLocation: ["lugardetrabajo", "lugartrabajo", "lugar", "sede"],
  municipality: ["municipio", "ciudad"],
  phone: ["celular", "movil", "telefonocelular"],
  landline: ["telefono", "telefonofijo", "fijo"],
  email: ["email", "correo", "correoelectronico"],
  hireDate: ["fechadeingreso", "fechaingreso", "ingreso"],
  contractEndDate: ["findecontrato", "fincontrato", "vencimientocontrato"],
  contractType: ["tipocontrato", "tipodecontrato", "contrato"],
  exitDate: ["fechadesalida", "fechasalida", "salida", "retiro"],
  status: ["estado", "situacion"],
};

const MONTHS = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lowercase letters and digits only: "N° Carpeta" becomes "ncarpeta". */
function normalize(value: unknown): string {
  return searchKey(String(value ?? ""));
}

/** The text of a cell, or null for blanks and placeholders such as "-", "N/A" or "nan". */
function text(value: Cell | undefined): string | null {
  if (value === null || value === undefined) return null;
  let s = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();
  if (!s || ["nan", "-", "n/a", "na"].includes(s.toLowerCase())) return null;
  // A number typed in Excel as 123 can come back as "123.0".
  if (/^\d+\.0$/.test(s)) s = s.slice(0, -2);
  return s;
}

/** The month of a name or number, tolerating abbreviations and typos ("SEPT"); null when it resembles none. */
function monthNumber(token: string): number | null {
  const t = normalize(token).toUpperCase();
  if (/^\d+$/.test(t)) {
    const n = Number(t);
    return n >= 1 && n <= 12 ? n : null;
  }
  let best: number | null = null;
  let bestScore = 0;
  MONTHS.forEach((month, i) => {
    let score = 0;
    for (let k = 0; k < Math.min(t.length, month.length); k++) if (t[k] === month[k]) score++;
    if (month.startsWith(t.slice(0, 3))) score += 3;
    if (score > bestScore) {
      bestScore = score;
      best = i + 1;
    }
  });
  return bestScore >= 3 ? best : null;
}

function isRealDay(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** An Excel date or text DD/MM/YYYY (also DD/MES/YYYY) as an ISO day; null when unreadable or not a real day. */
export function parseImportDate(value: Cell | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  // Excel dates come as midnight UTC of the typed day.
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const s = text(value);
  if (!s) return null;
  const parts = s.split(/[/\-.]/);
  if (parts.length !== 3) return null;
  const day = Number(parts[0].replace(/\D/g, ""));
  const month = monthNumber(parts[1]);
  let year = Number(parts[2].replace(/\D/g, ""));
  if (year < 100) year += 2000;
  if (!day || !month || year < 1900 || year > 2100 || !isRealDay(year, month, day)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The first row that names a Cédula column, with the column of every field it names. */
function detectHeader(rows: SheetGrid["rows"]): { index: number; columns: Partial<Record<FieldKey, number>> } | null {
  const fields = Object.keys(FIELD_ALIASES) as FieldKey[];
  for (let i = 0; i < rows.length; i++) {
    const columns: Partial<Record<FieldKey, number>> = {};
    (rows[i] ?? []).forEach((cell, col) => {
      const key = normalize(cell);
      if (!key) return;
      for (const field of fields) {
        if (columns[field] !== undefined) continue;
        if (FIELD_ALIASES[field].some((alias) => key === alias || key.startsWith(alias))) columns[field] = col;
      }
    });
    if (columns.cedula !== undefined) return { index: i, columns };
  }
  return null;
}

/** Reads every sheet that has a Cédula header into normalized rows, plus the warnings found on the way. */
export function parseEmployeeSheets(sheets: readonly SheetGrid[]): ParseResult {
  const rows: ParsedEmployeeRow[] = [];
  const issues: ImportIssue[] = [];
  const detected = new Set<FieldKey>();
  const sheetsWithData: string[] = [];
  const seen = new Map<string, number>();

  for (const { name, rows: grid } of sheets) {
    const header = detectHeader(grid);
    if (!header) continue;
    sheetsWithData.push(name);
    for (const field of Object.keys(header.columns) as FieldKey[]) detected.add(field);

    for (let i = header.index + 1; i < grid.length; i++) {
      const cells = grid[i] ?? [];
      const cell = (field: FieldKey): Cell | undefined => (header.columns[field] === undefined ? null : cells[header.columns[field]]);
      const at = (field: FieldKey) => text(cell(field));
      const rowNumber = i + 1;
      const issue = (message: string) => issues.push({ sheet: name, rowNumber, message });

      const rawCedula = at("cedula");
      if (!rawCedula) continue;
      // A repeated header row or a section banner.
      if (normalize(rawCedula) === "cedula") continue;
      const cedula = rawCedula.replace(/\D/g, "");
      if (!cedula) {
        issue(`Cédula inválida: "${rawCedula}"`);
        continue;
      }

      const firstName = at("firstName");
      const lastName = at("lastName");
      if (!firstName && !lastName) issue("Falta nombre y apellido");

      const previous = seen.get(cedula);
      if (previous) issue(`Cédula duplicada (${cedula}), también en la fila ${previous}. Se usará el último registro.`);
      seen.set(cedula, rowNumber);

      const email = at("email");
      if (email && !EMAIL.test(email)) issue(`Email inválido: "${email}"`);

      const date = (field: "hireDate" | "contractEndDate" | "exitDate"): string | null => {
        const parsed = parseImportDate(cell(field));
        const raw = at(field);
        if (raw && !parsed) issue(`Fecha inválida en ${FIELD_LABELS[field]}: "${raw}" (usa DD/MM/AAAA)`);
        return parsed;
      };
      const hireDate = date("hireDate");
      const endDate = date("contractEndDate");
      const exitDate = date("exitDate");

      const typeText = (at("contractType") ?? "").toUpperCase();
      const contractType: ParsedEmployeeRow["contractType"] = typeText.includes("INDEF") ? "indefinido" : typeText.includes("FIJO") || endDate ? "fijo" : null;

      const statusText = (at("status") ?? "").toUpperCase();
      const status: ParsedEmployeeRow["status"] = statusText.startsWith("R") || (!statusText && exitDate) ? "retirado" : statusText ? "activo" : null;

      rows.push({
        sheet: name,
        rowNumber,
        cedula,
        firstName,
        lastName,
        fullName: [firstName, lastName].filter(Boolean).join(" ") || cedula,
        position: at("position"),
        workLocation: at("workLocation"),
        municipality: at("municipality"),
        phone: at("phone"),
        landline: at("landline"),
        email,
        hireDate,
        contractEndDate: contractType === "indefinido" ? null : endDate,
        contractType,
        exitDate,
        status,
        folderNumber: at("folderNumber"),
      });
    }
  }

  const all = Object.keys(FIELD_LABELS) as FieldKey[];
  return {
    rows,
    issues,
    detected: all.filter((f) => detected.has(f)).map((f) => FIELD_LABELS[f]),
    missing: all.filter((f) => !detected.has(f)).map((f) => FIELD_LABELS[f]),
    sheets: sheetsWithData,
  };
}

/** The company whose name shares the most words with the sheet's name; null when none does. */
export function matchCompany(sheet: string, companies: ReadonlyArray<{ id: string; name: string }>): string | null {
  const words = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  const tokens = words(sheet);
  let bestId: string | null = null;
  let bestScore = 0;
  for (const company of companies) {
    const companyWords = words(company.name);
    const score = tokens.filter((t) => companyWords.some((w) => w.startsWith(t) || t.startsWith(w))).length;
    if (score > bestScore) {
      bestScore = score;
      bestId = company.id;
    }
  }
  return bestId;
}

/** One row per cédula: the last one in the file wins, as the warning promises. Order follows the winners' position. */
export function dedupeByCedula(rows: readonly ParsedEmployeeRow[]): ParsedEmployeeRow[] {
  const last = new Map<string, number>();
  rows.forEach((r, i) => last.set(r.cedula, i));
  return rows.filter((r, i) => last.get(r.cedula) === i);
}

/** What the import writes for an employee that does not exist yet. */
export interface EmployeeImportInsert {
  cedula: string;
  companyId: string | null;
  fullName: string;
  firstName: string | null;
  lastName: string | null;
  position: string;
  workLocation: string | null;
  municipality: string | null;
  phone: string | null;
  landline: string | null;
  email: string | null;
  hireDate: string | null;
  contractType: "fijo" | "indefinido";
  contractEndDate: string | null;
  exitDate: string | null;
  status: "activo" | "retirado";
  folderNumber: string | null;
}

/** What the import changes on an existing employee: only the fields the file filled in. */
export type EmployeeImportUpdate = Partial<Omit<EmployeeImportInsert, "cedula">>;

export function toEmployeeInsert(row: ParsedEmployeeRow, companyId: string | null): EmployeeImportInsert {
  return {
    cedula: row.cedula,
    companyId,
    fullName: row.fullName,
    firstName: row.firstName,
    lastName: row.lastName,
    position: row.position ?? "Sin cargo",
    workLocation: row.workLocation,
    municipality: row.municipality,
    phone: row.phone,
    landline: row.landline,
    email: row.email,
    hireDate: row.hireDate,
    contractType: row.contractType ?? "indefinido",
    contractEndDate: row.contractEndDate,
    exitDate: row.exitDate,
    status: row.status ?? "activo",
    folderNumber: row.folderNumber,
  };
}

export function toEmployeeUpdate(row: ParsedEmployeeRow, companyId: string | null): EmployeeImportUpdate {
  const update: EmployeeImportUpdate = {};
  const set = <K extends keyof EmployeeImportUpdate>(key: K, value: EmployeeImportUpdate[K] | null) => {
    if (value !== null && value !== undefined) update[key] = value;
  };
  set("companyId", companyId);
  // Without names the row's full name is only its cédula: keep the stored one.
  if (row.firstName || row.lastName) set("fullName", row.fullName);
  set("firstName", row.firstName);
  set("lastName", row.lastName);
  set("position", row.position);
  set("workLocation", row.workLocation);
  set("municipality", row.municipality);
  set("phone", row.phone);
  set("landline", row.landline);
  set("email", row.email);
  set("hireDate", row.hireDate);
  set("contractType", row.contractType);
  set("contractEndDate", row.contractEndDate);
  set("exitDate", row.exitDate);
  set("status", row.status);
  set("folderNumber", row.folderNumber);
  return update;
}
