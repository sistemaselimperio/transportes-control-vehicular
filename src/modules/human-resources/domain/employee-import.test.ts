import { describe, expect, it } from "vitest";
import {
  dedupeByCedula,
  matchCompany,
  parseEmployeeSheets,
  parseImportDate,
  toEmployeeInsert,
  toEmployeeUpdate,
  type Cell,
  type ParsedEmployeeRow,
} from "./employee-import";

const HEADER = ["N° Carpeta", "Cédula", "Apellidos", "Nombres", "Cargo", "Lugar de Trabajo", "Municipio", "Celular", "Teléfono", "Email", "Fecha de Ingreso", "Fin de Contrato", "Tipo Contrato", "Fecha de Salida", "Estado"];

/** A sheet with a banner row, the header, and the given data rows (each padded by name → column). */
function sheet(name: string, rows: Array<Record<string, Cell>>, header: string[] = HEADER) {
  const grid: Cell[][] = [["LISTADO DE PERSONAL", ...Array(header.length - 1).fill(null)], header];
  for (const r of rows) grid.push(header.map((h) => r[h] ?? null));
  return { name, rows: grid };
}

const ana = {
  "N° Carpeta": "103",
  Cédula: "1.053.344.163",
  Apellidos: "VELASQUEZ SILVA",
  Nombres: "ANA PAOLA",
  Cargo: "Operaria",
  "Fecha de Ingreso": "26/01/2025",
  "Fin de Contrato": "26/04/2025",
  Celular: 3144051618,
};

describe("parseImportDate", () => {
  it("reads Excel dates with the UTC calendar day", () => {
    expect(parseImportDate(new Date(Date.UTC(2026, 7, 15)))).toBe("2026-08-15");
  });

  it("reads DD/MM/YYYY, DD-MM-YYYY and two-digit years", () => {
    expect(parseImportDate("15/08/2026")).toBe("2026-08-15");
    expect(parseImportDate("5-8-2026")).toBe("2026-08-05");
    expect(parseImportDate("15/08/26")).toBe("2026-08-15");
  });

  it("reads month names and abbreviations in Spanish", () => {
    expect(parseImportDate("15/AGOSTO/2026")).toBe("2026-08-15");
    expect(parseImportDate("15/ago/2026")).toBe("2026-08-15");
    expect(parseImportDate("3/sept/2026")).toBe("2026-09-03");
  });

  it("returns null for blanks, words and dates that do not exist", () => {
    expect(parseImportDate(null)).toBeNull();
    expect(parseImportDate("")).toBeNull();
    expect(parseImportDate("INDEFINIDO")).toBeNull();
    expect(parseImportDate("---")).toBeNull();
    expect(parseImportDate("31/02/2026")).toBeNull();
    expect(parseImportDate("15/13/2026")).toBeNull();
    expect(parseImportDate("15/08/1850")).toBeNull();
  });
});

describe("parseEmployeeSheets", () => {
  it("finds the header below a banner and maps one row per employee", () => {
    const result = parseEmployeeSheets([sheet("FABIAN PAEZ", [ana])]);
    expect(result.issues).toEqual([]);
    expect(result.sheets).toEqual(["FABIAN PAEZ"]);
    expect(result.rows).toEqual([
      {
        sheet: "FABIAN PAEZ",
        rowNumber: 3,
        cedula: "1053344163",
        firstName: "ANA PAOLA",
        lastName: "VELASQUEZ SILVA",
        fullName: "ANA PAOLA VELASQUEZ SILVA",
        position: "Operaria",
        workLocation: null,
        municipality: null,
        phone: "3144051618",
        landline: null,
        email: null,
        hireDate: "2025-01-26",
        contractEndDate: "2025-04-26",
        contractType: "fijo",
        exitDate: null,
        status: null,
        folderNumber: "103",
      },
    ]);
  });

  it("reads a numeric cédula and drops a trailing .0", () => {
    const rows = parseEmployeeSheets([sheet("A", [{ ...ana, Cédula: 80123456 }, { ...ana, Cédula: "52111222.0" }])]).rows;
    expect(rows.map((r) => r.cedula)).toEqual(["80123456", "52111222"]);
  });

  it("skips blank rows and repeated header rows", () => {
    const result = parseEmployeeSheets([sheet("A", [ana, {}, { Cédula: "CÉDULA", Nombres: "x" }])]);
    expect(result.rows).toHaveLength(1);
    expect(result.issues).toEqual([]);
  });

  it("reports a cédula without digits and skips the row", () => {
    const result = parseEmployeeSheets([sheet("A", [{ ...ana, Cédula: "SIN CC" }])]);
    expect(result.rows).toEqual([]);
    expect(result.issues).toEqual([{ sheet: "A", rowNumber: 3, message: 'Cédula inválida: "SIN CC"' }]);
  });

  it("warns, but keeps the row, when the name is missing", () => {
    const result = parseEmployeeSheets([sheet("A", [{ ...ana, Nombres: null, Apellidos: null }])]);
    expect(result.rows[0].fullName).toBe("1053344163");
    expect(result.issues.map((i) => i.message)).toEqual(["Falta nombre y apellido"]);
  });

  it("warns of a repeated cédula, pointing at the earlier row", () => {
    const result = parseEmployeeSheets([sheet("A", [ana, ana])]);
    expect(result.rows).toHaveLength(2);
    expect(result.issues).toEqual([
      { sheet: "A", rowNumber: 4, message: "Cédula duplicada (1053344163), también en la fila 3. Se usará el último registro." },
    ]);
  });

  it("warns of an invalid email and of an unreadable date, keeping the rest of the row", () => {
    const result = parseEmployeeSheets([sheet("A", [{ ...ana, Email: "no-es-correo", "Fecha de Ingreso": "29/XX/2025" }])]);
    expect(result.rows[0].email).toBe("no-es-correo");
    expect(result.rows[0].hireDate).toBeNull();
    expect(result.issues.map((i) => i.message)).toEqual([
      'Email inválido: "no-es-correo"',
      'Fecha inválida en Fecha de Ingreso: "29/XX/2025" (usa DD/MM/AAAA)',
    ]);
  });

  it("does not warn for placeholder cells such as - or N/A", () => {
    const result = parseEmployeeSheets([sheet("A", [{ ...ana, "Fecha de Salida": "-", "Fin de Contrato": "N/A", Email: "na" }])]);
    expect(result.issues).toEqual([]);
    expect(result.rows[0].contractEndDate).toBeNull();
  });

  it("infers the contract type from the column or the end date", () => {
    const rows = parseEmployeeSheets([
      sheet("A", [
        { ...ana, Cédula: "1", "Tipo Contrato": "TERMINO INDEFINIDO", "Fin de Contrato": "26/04/2025" },
        { ...ana, Cédula: "2", "Tipo Contrato": "TERMINO FIJO", "Fin de Contrato": null },
        { ...ana, Cédula: "3", "Fin de Contrato": "26/04/2025" },
        { ...ana, Cédula: "4", "Fin de Contrato": null },
      ]),
    ]).rows;
    expect(rows.map((r) => [r.contractType, r.contractEndDate])).toEqual([
      ["indefinido", null],
      ["fijo", null],
      ["fijo", "2025-04-26"],
      [null, null],
    ]);
  });

  it("infers the status from the Estado column or the exit date", () => {
    const rows = parseEmployeeSheets([
      sheet("A", [
        { ...ana, Cédula: "1", Estado: "RETIRADO" },
        { ...ana, Cédula: "2", Estado: "ACTIVO" },
        { ...ana, Cédula: "3", "Fecha de Salida": "01/03/2026" },
        { ...ana, Cédula: "4" },
      ]),
    ]).rows;
    expect(rows.map((r) => r.status)).toEqual(["retirado", "activo", "retirado", null]);
  });

  it("reads every sheet that has a Cédula header and ignores the others", () => {
    const result = parseEmployeeSheets([
      sheet("A", [ana]),
      { name: "NOTAS", rows: [["solo texto"], ["más texto"]] },
      sheet("B", [{ ...ana, Cédula: "2" }]),
    ]);
    expect(result.sheets).toEqual(["A", "B"]);
    expect(result.rows.map((r) => r.sheet)).toEqual(["A", "B"]);
  });

  it("matches header aliases without accents or case", () => {
    const result = parseEmployeeSheets([
      { name: "A", rows: [["DOCUMENTO", "nombres", "APELLIDO", "Fecha ingreso"], ["123", "Ana", "Gómez", "01/02/2025"]] },
    ]);
    expect(result.rows[0]).toMatchObject({ cedula: "123", firstName: "Ana", lastName: "Gómez", hireDate: "2025-02-01" });
  });

  it("lists detected and missing columns by their label", () => {
    const result = parseEmployeeSheets([{ name: "A", rows: [["Cédula", "Nombres"], ["123", "Ana"]] }]);
    expect(result.detected).toEqual(["Cédula", "Nombres"]);
    expect(result.missing).toContain("Cargo");
    expect(result.missing).not.toContain("Cédula");
  });

  it("returns nothing for a workbook without a Cédula column", () => {
    const result = parseEmployeeSheets([{ name: "A", rows: [["Nombre", "Cargo"], ["Ana", "x"]] }]);
    expect(result).toMatchObject({ rows: [], sheets: [], detected: [] });
  });
});

describe("matchCompany", () => {
  const companies = [
    { id: "c1", name: "Plantuladora El Imperio" },
    { id: "c2", name: "Transportes El Imperio" },
    { id: "c3", name: "Fabián Páez" },
  ];

  it("matches the sheet name against the company name by words", () => {
    expect(matchCompany("FABIAN PAEZ", companies)).toBe("c3");
    expect(matchCompany("TRANSPORTES", companies)).toBe("c2");
    expect(matchCompany("plantuladora", companies)).toBe("c1");
  });

  it("returns null when nothing resembles it", () => {
    expect(matchCompany("HOJA1", companies)).toBeNull();
    expect(matchCompany("", companies)).toBeNull();
  });
});

describe("dedupeByCedula", () => {
  const parsed = (cedula: string, position: string): ParsedEmployeeRow => ({
    ...parseEmployeeSheets([sheet("A", [{ ...ana, Cédula: cedula, Cargo: position }])]).rows[0],
  });

  it("keeps the last row of each cédula, in file order", () => {
    const rows = [parsed("1", "a"), parsed("2", "b"), parsed("1", "c")];
    expect(dedupeByCedula(rows).map((r) => [r.cedula, r.position])).toEqual([
      ["2", "b"],
      ["1", "c"],
    ]);
  });
});

describe("toEmployeeInsert", () => {
  const row = parseEmployeeSheets([sheet("A", [ana])]).rows[0];

  it("fills what a new employee needs when the file does not say", () => {
    const insert = toEmployeeInsert({ ...row, position: null, hireDate: null, contractType: null, status: null }, "c1");
    expect(insert).toMatchObject({ cedula: "1053344163", companyId: "c1", position: "Sin cargo", hireDate: null, contractType: "indefinido", status: "activo" });
  });

  it("keeps what the file says", () => {
    const insert = toEmployeeInsert({ ...row, status: "retirado", exitDate: "2026-03-01" }, null);
    expect(insert).toMatchObject({ companyId: null, position: "Operaria", hireDate: "2025-01-26", contractType: "fijo", contractEndDate: "2025-04-26", exitDate: "2026-03-01", status: "retirado" });
  });
});

describe("toEmployeeUpdate", () => {
  const row = parseEmployeeSheets([sheet("A", [ana])]).rows[0];

  it("never overwrites stored data with a cell the file left empty", () => {
    const sparse: ParsedEmployeeRow = { ...row, firstName: null, lastName: null, fullName: row.cedula, position: null, phone: null, email: null, hireDate: null, contractType: null, contractEndDate: null, status: null, folderNumber: null };
    expect(toEmployeeUpdate(sparse, null)).toEqual({});
  });

  it("writes the cells the file filled, including the company when the sheet matched one", () => {
    expect(toEmployeeUpdate(row, "c1")).toEqual({
      companyId: "c1",
      fullName: "ANA PAOLA VELASQUEZ SILVA",
      firstName: "ANA PAOLA",
      lastName: "VELASQUEZ SILVA",
      position: "Operaria",
      phone: "3144051618",
      hireDate: "2025-01-26",
      contractType: "fijo",
      contractEndDate: "2025-04-26",
      folderNumber: "103",
    });
  });

  it("applies status and exit date only when the file carries them", () => {
    const retired = { ...row, status: "retirado" as const, exitDate: "2026-03-01" };
    expect(toEmployeeUpdate(retired, null)).toMatchObject({ status: "retirado", exitDate: "2026-03-01" });
    expect(toEmployeeUpdate(row, null)).not.toHaveProperty("status");
    expect(toEmployeeUpdate(row, null)).not.toHaveProperty("exitDate");
  });
});
