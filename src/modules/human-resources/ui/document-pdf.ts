/**
 * Generates and downloads a PDF straight from the browser (no new windows or popups), with jsPDF.
 * Ported verbatim from the legacy app so the output stays identical. Browser only: it reads logo images over `fetch`.
 */

import {
  constanciaLine,
  fmtCiudadFecha,
  fmtCOP,
  fmtTasa,
  fmtFechaLarga,
  pazYSalvoLine,
  type LiquidacionCalc,
  type LiquidacionInput,
} from "../domain/liquidation";
import { ACCEPTANCE_HEADING, contractChangeBody } from "../domain/contract-change-notice";
import type { ContractNoticeInput } from "../domain/contract-notice";
import { driverContractBody, driverContractClosing, type DriverContractInput } from "../domain/driver-contract";
import { employmentCertificateBody, type EmploymentCertificateInput } from "../domain/employment-certificate";
import { RECEIPT_HEADING, terminationBody } from "../domain/termination-notice";
import { EMPLOYER_SIGNATURE_MARKER, SIGNATURE_MARKER, docBlocks, tableColumnWeights } from "../domain/document-text";
import {
  fmtIngreso,
  fmtNum,
  mesNombre,
  type NominaCalc,
  type NominaInput,
} from "../domain/payroll-slip";
import {
  DOTACION_CODIGO,
  DOTACION_COMPROMISO,
  DOTACION_FECHA_FORMATO,
  DOTACION_SECCIONES,
  DOTACION_TITULO,
  DOTACION_VERSION,
  dotacionFechaPartes,
  dotacionFilas,
  type DotacionInput,
  type DotacionItem,
} from "../domain/equipment-delivery";
import type { Carta, CartaSegmento } from "../domain/letter";
import { dvCarta, type DescuentoVacacionesInput } from "../domain/vacation-discount";
import { diasNoLaboradosCarta, type DiasNoLaboradosInput } from "../domain/unworked-days";

function slug(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80) || "documento"
  );
}

const MONTHS = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];

export function pdfFileName(title: string): string {
  const d = new Date();
  const stamp = `${d.getDate()}${MONTHS[d.getMonth()]}${d.getFullYear()}`;
  return `${slug(title)}_${stamp}.pdf`;
}

/** What to do with a finished PDF: save it to the downloads folder or open the browser print dialog. */
export type PdfOutput = "download" | "print";

/**
 * Opens the print dialog of the browser for a PDF: the blob is loaded in an off-screen iframe and printed from
 * there, so nothing is downloaded. When the browser cannot print from the frame the PDF opens in a new tab.
 */
export function printPdfBlob(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  const release = () => {
    frame.remove();
    URL.revokeObjectURL(url);
  };
  frame.onload = () => {
    try {
      const win = frame.contentWindow;
      if (!win) throw new Error("no frame window");
      win.focus();
      win.print();
      // The dialog is modal in most browsers; keep the frame a while for the ones where print() returns at once.
      window.setTimeout(release, 120_000);
    } catch {
      window.open(url, "_blank", "noopener");
      window.setTimeout(release, 120_000);
    }
  };
  frame.src = url;
  document.body.appendChild(frame);
}

function finishPdf(doc: import("jspdf").jsPDF, fileName: string, output: PdfOutput = "download"): void {
  if (output === "print") printPdfBlob(doc.output("blob"));
  else doc.save(fileName);
}

/** La línea donde se firma: negra y más gruesa que las demás, para que resalte. */
function signatureLine(doc: import("jspdf").jsPDF, x: number, y: number, width: number): void {
  doc.setDrawColor(0);
  doc.setLineWidth(0.6);
  doc.line(x, y, x + width, y);
  doc.setLineWidth(0.2);
}

async function loadImage(url: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const data = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(new Error("read error"));
      fr.readAsDataURL(blob);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image error"));
      el.src = data;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (data.startsWith("data:image/png") || data.startsWith("data:image/jpeg")) {
      return { data, w, h };
    }
    /* jsPDF solo entiende PNG/JPEG: otros formatos (webp, svg…) se pasan a PNG sin recortar. */
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")?.drawImage(img, 0, 0, w, h);
    return { data: canvas.toDataURL("image/png"), w, h };
  } catch {
    return null;
  }
}

/** Crea el PDF y lo descarga directamente a la carpeta de Descargas. */
export async function downloadDocumentPdf(opts: {
  title: string;
  text: string;
  logoUrl?: string | null;
  /** Firma del trabajador (PNG data URL). */
  firma?: string | null;
  /** Letra, interlineado y márgenes un poco menores, para que una carta quepa en una hoja. */
  compact?: boolean;
  /** Línea desde la que el resto del texto va junto: si no cabe, pasa completo a la hoja siguiente. */
  keepTogetherFrom?: string;
  fileName?: string;
  output?: PdfOutput;
}): Promise<boolean> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "letter" });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 20;
  const marginTop = opts.compact ? 15 : 20;
  const marginBottom = opts.compact ? 15 : 20;
  const logoH = opts.compact ? 18 : 24;
  const fontSize = opts.compact ? 11 : 12;
  const maxW = pageW - marginX * 2;
  let y = marginTop;

  if (opts.logoUrl) {
    const img = await loadImage(opts.logoUrl);
    if (img) {
      const scale = Math.min(maxW / img.w, logoH / img.h);
      const w = img.w * scale;
      const h = img.h * scale;
      const fmt = img.data.startsWith("data:image/png") ? "PNG" : "JPEG";
      doc.addImage(img.data, fmt, marginX, y, w, h);
      y += h + (opts.compact ? 7 : 10);
    }
  }

  doc.setFont("times", "normal");
  doc.setFontSize(fontSize);
  const lineH = opts.compact ? 4.7 : 6.2;
  const signatureH = 18;

  /* Alto del texto desde `keepTogetherFrom` hasta su último renglón, con el espacio de la firma. */
  const closingHeight = (from: string) =>
    opts.text
      .slice(opts.text.lastIndexOf(from))
      .split("\n")
      .reduce((sum, line) => sum + (line === SIGNATURE_MARKER || line === EMPLOYER_SIGNATURE_MARKER ? signatureH + lineH : (line ? (doc.splitTextToSize(line, maxW) as string[]).length : 1) * lineH), -lineH);

  const writeText = (text: string) => {
    for (const para of text.split("\n")) {
      if (para && para === opts.keepTogetherFrom && y + closingHeight(para) > pageH - marginBottom) {
        doc.addPage();
        y = marginTop;
      }
      const lines = para.length ? doc.splitTextToSize(para, maxW) : [""];
      for (const line of lines) {
        if (y > pageH - marginBottom) {
          doc.addPage();
          y = marginTop;
        }
        doc.text(line, marginX, y);
        y += lineH;
      }
    }
  };

  /* Tabla: etiquetas (columnas pares) en negrilla; la última celda de cada fila ocupa el resto. */
  const writeTable = (rows: string[][]) => {
    const weights = tableColumnWeights(rows);
    const total = weights.reduce((a, w) => a + w, 0);
    const widths = weights.map((w) => (w / total) * maxW);
    const pad = 1.8;
    const cellLineH = 4.8;
    doc.setFontSize(10.5);
    doc.setLineWidth(0.2);
    y -= 4;
    for (const row of rows) {
      const cells = row.map((txt, k) => {
        const w =
          k === row.length - 1 ? widths.slice(k).reduce((a, b) => a + b, 0) : widths[k]!;
        doc.setFont("times", k % 2 === 0 ? "bold" : "normal");
        const lines = doc.splitTextToSize(txt, w - pad * 2) as string[];
        return { lines, w, bold: k % 2 === 0 };
      });
      const h = Math.max(...cells.map((c) => c.lines.length)) * cellLineH + pad * 2;
      if (y + h > pageH - marginBottom) {
        doc.addPage();
        y = marginTop;
      }
      let x = marginX;
      for (const c of cells) {
        doc.rect(x, y, c.w, h);
        doc.setFont("times", c.bold ? "bold" : "normal");
        doc.text(c.lines, x + pad, y + pad + 3.4);
        x += c.w;
      }
      y += h;
    }
    doc.setFont("times", "normal");
    doc.setFontSize(fontSize);
    y += lineH;
  };

  /* Línea donde firma el trabajador, sin separarla de los datos que van debajo. */
  const writeSignature = (firma?: string | null) => {
    const h = signatureH;
    const sigW = 70;
    if (y + h + lineH * 3 > pageH - marginBottom) {
      doc.addPage();
      y = marginTop;
    }
    y += h;
    if (firma) doc.addImage(firma, "PNG", marginX, y - h - 1, Math.min(sigW, (h * 600) / 220), h);
    signatureLine(doc, marginX, y, sigW);
    y += lineH;
  };

  for (const block of docBlocks(opts.text)) {
    if (block.type === "table") writeTable(block.rows);
    else if (block.type === "signature") writeSignature(opts.firma);
    else if (block.type === "employer-signature") writeSignature();
    else writeText(block.text);
  }

  finishPdf(doc, opts.fileName ?? pdfFileName(opts.title), opts.output);
  return true;
}

/** Liquidación con el formato del Excel de referencia (sin colores de fondo). */
export async function downloadLiquidacionPdf(opts: {
  input: LiquidacionInput;
  calc: LiquidacionCalc;
  logoUrl?: string | null;
  /** Firma del trabajador (PNG data URL). */
  firma?: string | null;
  fileName?: string;
  output?: PdfOutput;
}): Promise<boolean> {
  const { input: i, calc: c } = opts;
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "letter" });

  const pageW = doc.internal.pageSize.getWidth();
  const mx = 18;
  const right = pageW - mx;
  const innerW = right - mx;
  let y = 18;

  doc.setDrawColor(0);
  doc.setTextColor(0);
  doc.setLineWidth(0.2);

  /* Logo + título: el título se centra en el espacio libre a la derecha del logo. */
  let logoRight = mx;
  if (opts.logoUrl) {
    const img = await loadImage(opts.logoUrl);
    if (img) {
      /* Se respeta la proporción original: cabe completo en una caja de 80 x 30 mm. */
      const scale = Math.min(80 / img.w, 30 / img.h);
      const w = img.w * scale;
      const h = img.h * scale;
      const fmt = img.data.startsWith("data:image/png") ? "PNG" : "JPEG";
      doc.addImage(img.data, fmt, mx, y + (30 - h) / 2, w, h);
      logoRight = mx + w + 6;
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  const titleX = logoRight > mx ? (logoRight + right) / 2 : pageW / 2;
  doc.text("LIQUIDACIÓN", titleX, y + 17, { align: "center" });
  y += 36;

  /* Cuadrícula del encabezado: 4 columnas */
  const cols = [44, 50, 44, innerW - 138];
  const xs = [mx, mx + cols[0]!, mx + cols[0]! + cols[1]!, mx + cols[0]! + cols[1]! + cols[2]!];
  const rowH = 7;
  doc.setFontSize(8);
  const cellText = (txt: string, x: number, w: number, top: number, bold: boolean) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    const fit = doc.splitTextToSize(txt, w - 3)[0] ?? "";
    doc.text(fit, x + 1.5, top + 4.6);
  };
  const row = (cells: [string, string, string, string] | [string, string], span = false) => {
    doc.rect(mx, y, innerW, rowH);
    if (span) {
      doc.line(xs[1]!, y, xs[1]!, y + rowH);
      cellText(cells[0], xs[0]!, cols[0]!, y, true);
      cellText(cells[1], xs[1]!, cols[1]! + cols[2]! + cols[3]!, y, false);
    } else {
      for (let k = 1; k < 4; k++) doc.line(xs[k]!, y, xs[k]!, y + rowH);
      for (let k = 0; k < 4; k++) cellText(cells[k] ?? "", xs[k]!, cols[k]!, y, k % 2 === 0);
    }
    y += rowH;
  };
  row(["CIUDAD Y FECHA", fmtCiudadFecha(i.ciudad, i.fecha), "DEPENDENCIA", i.dependencia.toUpperCase()]);
  row(["NOMBRE DEL TRABAJADOR", i.nombre.toUpperCase(), "CÉDULA", `${i.cedula} DE ${i.ciudad.toUpperCase()}`]);
  row(["CARGO", i.cargo.toUpperCase()], true);
  row(["FECHA DE INGRESO", fmtFechaLarga(i.fechaIngreso), "HASTA", fmtFechaLarga(i.fechaHasta)]);
  row(["NÚMERO DÍAS SERVICIO", String(i.diasServicio), "SALARIO BÁSICO MENSUAL $", fmtCOP(i.salario)]);
  row(["", "", "AUXILIO DE TRANSPORTE $", fmtCOP(i.auxilio)]);
  y += 6;

  /* Conceptos */
  doc.setFontSize(9);
  const concept = (n: number, title: string, formula: string, result: number) => {
    doc.setFont("helvetica", "bold");
    doc.text(`${n} ${title}`, mx, y);
    doc.text(fmtCOP(result), right, y, { align: "right" });
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.text(formula, mx, y);
    y += 3;
    doc.line(mx, y, right, y);
    y += 4.5;
  };
  concept(
    1,
    "CESANTÍAS",
    `No. días trabajados ${i.diasCesantias}/${i.divCesantias} x salario básico mensual ${fmtCOP(c.base)} = ${fmtCOP(c.cesantias)}`,
    c.cesantias,
  );
  concept(
    2,
    "INTERESES CESANTÍAS",
    `Valor cesantías ${fmtCOP(c.valorCesantias)} x No. días trabajados ${i.diasIntereses}/${i.divIntereses} x ${fmtTasa(i.tasaIntereses)} = ${fmtCOP(c.intereses)}`,
    c.intereses,
  );
  concept(
    3,
    "PRIMA DE SERVICIOS",
    `No. días trabajados ${i.diasPrima}/${i.divPrima} x salario básico mensual ${fmtCOP(c.base)} = ${fmtCOP(c.prima)}`,
    c.prima,
  );
  concept(
    4,
    "VACACIONES",
    `No. días trabajados ${i.diasVacaciones}/${i.divVacaciones} x salario (sin auxilio) ${fmtCOP(i.salario)} = ${fmtCOP(c.vacaciones)}`,
    c.vacaciones,
  );

  /* Total */
  y += 2;
  doc.setLineWidth(0.5);
  doc.line(mx, y, right, y);
  y += 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("TOTAL LIQUIDACIÓN $", mx, y);
  doc.text(fmtCOP(c.total), right, y, { align: "right" });
  y += 3;
  doc.line(mx, y, right, y);
  doc.setLineWidth(0.2);
  y += 7;

  /* Firmas fijas al pie. Si la nota no cabe con letra normal, se achica (hasta 6.5 pt)
     para que todo quede en una hoja; si aun así no cabe, la nota sale completa y la
     constancia con las firmas pasa a la hoja siguiente. */
  const pageH = doc.internal.pageSize.getHeight();
  let sigY = pageH - 20;
  const sigTop = sigY - 25;
  const bottom = pageH - 18;

  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  const lineH = 4.5;
  const paz = doc.splitTextToSize(pazYSalvoLine(i), innerW) as string[];
  const cons = doc.splitTextToSize(constanciaLine(i), innerW) as string[];
  const constanciaH = 6 + paz.length * lineH + 4 + cons.length * lineH;

  const obs = i.observaciones?.trim();
  const noteLayout = (size: number) => {
    doc.setFontSize(size);
    const lines = obs ? (doc.splitTextToSize(obs, innerW) as string[]) : [];
    const lh = size * 0.5;
    return { size, lines, lh, h: lines.length ? 5 + lines.length * lh + 4 : 0 };
  };
  const space = sigTop - y - 5 - constanciaH;
  let note = noteLayout(9);
  for (const size of [8.5, 8, 7.5, 7, 6.5]) {
    if (note.h <= space) break;
    note = noteLayout(size);
  }
  const fitsOnePage = note.h <= space;
  if (!fitsOnePage) note = noteLayout(9);
  doc.setFontSize(9);

  if (note.lines.length) {
    doc.setFont("helvetica", "bold");
    doc.text("NOTA", mx, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(note.size);
    for (const line of note.lines) {
      if (y > bottom) {
        doc.addPage();
        y = 20;
      }
      doc.text(line, mx, y);
      y += note.lh;
    }
    doc.setFontSize(9);
    y += 4;
  }

  if (!fitsOnePage) {
    /* Bloque de constancia + firmas: si no cabe en la hoja actual (o seguimos en la
       primera), va a una hoja nueva. */
    const onFirstPage = doc.getNumberOfPages() === 1;
    if (onFirstPage || y + 5 + constanciaH + 50 > bottom) {
      doc.addPage();
      y = 20;
    }
    sigY = y + 5 + constanciaH + 40;
  }
  y += 5;

  /* Constancia */
  doc.setFont("helvetica", "bold");
  doc.text("HAGO CONSTAR", mx, y);
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.text(paz, mx, y);
  y += paz.length * lineH + 4;
  doc.text(cons, mx, y);

  /* Misma línea: [firma + huella del trabajador] a la izquierda, firma del empleador a la derecha. */
  y = sigY;
  const huellaW = 28;
  const sigW = 60;
  const xHuella = mx + sigW + 4;
  const xEmp = right - sigW;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  if (opts.firma) {
    const h = 18;
    doc.addImage(opts.firma, "PNG", mx, y - h - 1, Math.min(sigW, (h * 600) / 220), h);
  }
  signatureLine(doc, mx, y, sigW);
  doc.text("FIRMA DEL TRABAJADOR", mx, y + 4.5);
  doc.text(`No. CÉDULA: ${i.cedula || "____________________"}`, mx, y + 10);
  signatureLine(doc, xEmp, y, sigW);
  doc.text("FIRMA DEL EMPLEADOR", xEmp, y + 4.5);
  doc.rect(xHuella, y - 22, huellaW, 28);
  doc.text(["HUELLA DEL", "TRABAJADOR"], xHuella + huellaW / 2, y + 10, { align: "center" });

  finishPdf(doc, opts.fileName ?? pdfFileName(`Liquidacion ${i.nombre}`), opts.output);
  return true;
}

/** Recibo de pago mensual de nómina con el formato del Excel de referencia (hoja horizontal). */
export async function downloadNominaPdf(opts: {
  input: NominaInput;
  calc: NominaCalc;
  logoUrl?: string | null;
  /** Firma del trabajador (PNG data URL). */
  firma?: string | null;
  fileName?: string;
  output?: PdfOutput;
}): Promise<boolean> {
  const { input: i, calc: c } = opts;
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "letter", orientation: "landscape" });

  const pageW = doc.internal.pageSize.getWidth();
  const mx = 12;
  let y = 14;
  const mes = mesNombre(i.mes);

  doc.setDrawColor(0);
  doc.setTextColor(0);
  doc.setLineWidth(0.2);

  if (opts.logoUrl) {
    const img = await loadImage(opts.logoUrl);
    if (img) {
      const scale = Math.min(90 / img.w, 24 / img.h);
      const w = img.w * scale;
      const h = img.h * scale;
      const fmt = img.data.startsWith("data:image/png") ? "PNG" : "JPEG";
      doc.addImage(img.data, fmt, mx, y, w, h);
    }
  }
  y += 34;

  /* Encabezado: nombre, mes y año a la izquierda; cédula e ingreso a la derecha. */
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  const valX = mx + 26;
  const rightX = mx + 130;
  const value = (txt: string, x: number, top: number) => {
    doc.setFont("helvetica", "normal");
    doc.text(txt, x, top);
    doc.setFont("helvetica", "bold");
  };
  doc.text("NOMINA:", mx, y);
  value(i.nombre.toUpperCase(), valX, y);
  doc.text(`C.C. ${i.cedula} DE ${i.expedicion.toUpperCase()}`, rightX, y);
  y += 6;
  doc.text("MES:", mx, y);
  value(mes, valX, y);
  doc.text(`INGRESO: ${fmtIngreso(i.fechaIngreso)}`, rightX, y);
  y += 6;
  doc.text("AÑO:", mx, y);
  value(String(i.anio), valX, y);
  y += 9;

  doc.setFontSize(12);
  doc.text("RECIBO DE PAGO MENSUAL DE NOMINA", pageW / 2, y, { align: "center" });
  y += 6;
  doc.text(`MES DE ${mes} DE ${i.anio}`, pageW / 2, y, { align: "center" });
  y += 6;

  /* Tabla */
  const widths = [22, 34, 21, 13, 21, 19, 21, 18, 18, 18, 20, 0];
  widths[11] = pageW - mx * 2 - widths.reduce((a, b) => a + b, 0);
  const xs = widths.map((_, k) => mx + widths.slice(0, k).reduce((a, b) => a + b, 0));
  const span = (from: number, to: number) => ({
    x: xs[from]!,
    w: widths.slice(from, to + 1).reduce((a, b) => a + b, 0),
  });
  const box = (x: number, w: number, top: number, h: number, txt: string, size: number, bold = true) => {
    doc.rect(x, top, w, h);
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    const fit = (doc.splitTextToSize(txt, w - 1.5) as string[])[0] ?? "";
    doc.text(fit, x + w / 2, top + h / 2 + size * 0.13, { align: "center" });
  };

  const h1 = 7;
  const dev = span(4, 6);
  const ded = span(7, 10);
  box(dev.x, dev.w, y, h1, "DEVENGADO", 10);
  box(ded.x, ded.w, y, h1, "DEDUCCIONES", 10);
  y += h1;

  const headers = [
    "CÉDULA", "NOMBRE", "SALARIO", "N° DÍAS", "DEVENGADO", "AUX.TRASP", "TOTAL DEV",
    "SALUD", "PENSIÓN", "O. DEDUC", "TOTAL DED", "NETO PAGO",
  ];
  const h2 = 7;
  headers.forEach((t, k) => box(xs[k]!, widths[k]!, y, h2, t, 7.5));
  y += h2;

  const h3 = 14;
  const values: [string, number, boolean][] = [
    [i.cedula, 6.5, false],
    [i.nombre, 6.5, false],
    [fmtNum(i.salario), 9, false],
    [String(i.dias), 9, false],
    [fmtNum(c.devengado), 9, false],
    [fmtNum(c.auxTransporte), 9, false],
    [fmtNum(c.totalDevengado), 9, false],
    [fmtNum(c.salud), 9, false],
    [fmtNum(c.pension), 9, false],
    [fmtNum(i.otrasDeducciones), 9, false],
    [fmtNum(c.totalDeducciones), 9, false],
    [fmtNum(c.neto), 10, true],
  ];
  values.forEach(([t, size, bold], k) => box(xs[k]!, widths[k]!, y, h3, t, size, bold));
  y += h3;

  /* Firma del trabajador debajo de la tabla. */
  y += 28;
  const sigW = 70;
  if (opts.firma) {
    const h = 18;
    doc.addImage(opts.firma, "PNG", mx, y - h - 1, Math.min(sigW, (h * 600) / 220), h);
  }
  signatureLine(doc, mx, y, sigW);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("FIRMA", mx, y + 4.5);
  doc.text(`C.C. ${i.cedula}`, mx, y + 10);

  finishPdf(doc, opts.fileName ?? pdfFileName(`Nomina ${i.nombre} ${mes} ${i.anio}`), opts.output);
  return true;
}

/** Formato SG-SST de entrega de elementos de protección personal y dotación. */
export async function downloadDotacionPdf(opts: {
  input: DotacionInput;
  logoUrl?: string | null;
  /** Firma de quien recibe (PNG data URL). */
  firma?: string | null;
  fileName?: string;
  output?: PdfOutput;
}): Promise<boolean> {
  const { input: i } = opts;
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "letter" });

  const pageW = doc.internal.pageSize.getWidth();
  const mx = 14;
  const right = pageW - mx;
  const innerW = right - mx;
  let y = 14;

  doc.setDrawColor(0);
  doc.setTextColor(0);
  doc.setLineWidth(0.2);

  /* Encabezado: logo | sistema + título | código, fecha, versión. */
  const logoW = 42;
  const metaW = 42;
  const midX = mx + logoW;
  const midW = innerW - logoW - metaW;
  const metaX = right - metaW;
  const hRow = 11;
  doc.rect(mx, y, innerW, hRow * 2);
  doc.line(midX, y, midX, y + hRow * 2);
  doc.line(metaX, y, metaX, y + hRow * 2);
  doc.line(midX, y + hRow, right, y + hRow);
  if (opts.logoUrl) {
    const img = await loadImage(opts.logoUrl);
    if (img) {
      const scale = Math.min((logoW - 4) / img.w, (hRow * 2 - 4) / img.h);
      const w = img.w * scale;
      const h = img.h * scale;
      const fmt = img.data.startsWith("data:image/png") ? "PNG" : "JPEG";
      doc.addImage(img.data, fmt, mx + (logoW - w) / 2, y + (hRow * 2 - h) / 2, w, h);
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("SISTEMA GESTIÓN DE SEGURIDAD Y SALUD EN EL TRABAJO", midX + midW / 2, y + 6.5, {
    align: "center",
  });
  doc.setFontSize(8);
  const title = doc.splitTextToSize(DOTACION_TITULO, midW - 4) as string[];
  doc.text(title, midX + midW / 2, y + hRow + 4.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(`Código: ${DOTACION_CODIGO}`, metaX + 1.5, y + 4.2);
  doc.text(`Fecha: ${DOTACION_FECHA_FORMATO}`, metaX + 1.5, y + 8.8);
  doc.text(`Versión: ${DOTACION_VERSION}`, metaX + 1.5, y + hRow + 4.2);
  doc.text("Página 1 de 1", metaX + metaW / 2, y + hRow + 8.8, { align: "center" });
  y += hRow * 2 + 5;

  /* Fecha de entrega */
  const f = dotacionFechaPartes(i.fecha);
  const dW = 20;
  const dH = 5.5;
  doc.setFontSize(9);
  (["dd", "mm", "aaaa"] as const).forEach((k, n) => {
    const x = mx + n * dW;
    doc.rect(x, y, dW, dH);
    doc.rect(x, y + dH, dW, dH);
    doc.setFont("helvetica", "bold");
    doc.text(k, x + dW / 2, y + 4, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.text(f[k], x + dW / 2, y + dH + 4, { align: "center" });
  });
  y += dH * 2 + 4;

  const band = (txt: string, h = 5.5) => {
    doc.rect(mx, y, innerW, h);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(txt, pageW / 2, y + h / 2 + 1.3, { align: "center" });
    y += h;
  };
  /* Etiqueta + valor centrado sobre una línea. */
  const field = (label: string, value: string, x: number, lineX: number, lineEnd: number) => {
    doc.setFont("helvetica", "normal");
    doc.text(label, x, y);
    doc.line(lineX, y + 1, lineEnd, y + 1);
    const fit = (doc.splitTextToSize(value, lineEnd - lineX - 2) as string[])[0] ?? "";
    doc.text(fit, (lineX + lineEnd) / 2, y, { align: "center" });
  };

  band("DATOS DEL FUNCIONARIO");
  y += 7;
  doc.setFontSize(9);
  const col2 = mx + 118;
  field("Nombre:", i.nombre, mx + 1, mx + 24, col2 - 6);
  field("C.C.", i.cedula, col2, col2 + 14, right - 1);
  y += 8;
  field("Cargo:", i.cargo, mx + 1, mx + 24, col2 - 6);
  field("Proceso:", i.proceso, col2, col2 + 14, right - 1);
  y += 4;

  const half = innerW / 2;
  const markW = 18;
  const rowH = 5.4;
  const itemRow = (it: DotacionItem | undefined, x: number) => {
    if (!it) return;
    doc.setFont("helvetica", "normal");
    doc.text(it.label, x, y);
    const mX = x + half - markW - 8;
    doc.line(mX, y + 1, mX + markW, y + 1);
    if (i.entregados.includes(it.key)) {
      doc.setFont("helvetica", "bold");
      doc.text("X", mX + markW / 2, y, { align: "center" });
    }
  };
  for (const s of DOTACION_SECCIONES) {
    band(s.titulo);
    y += 4.5;
    doc.setFontSize(9);
    for (const [l, r] of dotacionFilas(s.key)) {
      itemRow(l, mx + 6);
      itemRow(r, mx + half + 2);
      y += rowH;
    }
    y += 0.5;
  }

  /* Compromiso */
  band("COMPROMISO");
  y += 3.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  for (const para of DOTACION_COMPROMISO) {
    const lines = doc.splitTextToSize(para, innerW) as string[];
    doc.text(lines, mx, y);
    y += lines.length * 3.8 + 1.5;
  }
  y += 1;

  /* Firmas */
  band("FIRMAS", 9);
  y += 26;
  const sigW = 72;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  signatureLine(doc, mx + 8, y, sigW);
  doc.text("QUIEN ENTREGA", mx + 8 + sigW / 2, y + 4.5, { align: "center" });
  const xRec = right - sigW - 8;
  if (opts.firma) {
    const h = 14;
    doc.addImage(opts.firma, "PNG", xRec, y - h - 1, Math.min(sigW, (h * 600) / 220), h);
  }
  signatureLine(doc, xRec, y, sigW);
  doc.text(["FIRMA DE QUIEN RECIBE EL ELEMENTO Y LEE EL", "COMPROMISO"], xRec, y + 4.5);
  doc.text(`C.C. No ${i.cedula}`, xRec + 24, y + 8.3);

  finishPdf(doc, opts.fileName ?? pdfFileName(`Entrega dotacion ${i.nombre}`), opts.output);
  return true;
}

/* Párrafo justificado que respeta negritas dentro del texto; devuelve la nueva y. */
function richParagraph(
  doc: import("jspdf").jsPDF,
  segs: CartaSegmento[],
  x: number,
  y: number,
  width: number,
  lineH: number,
): number {
  /* Palabras como secuencias de tramos: "C.C" en negrita + ". 123" forman una sola. */
  const words: CartaSegmento[][] = [[]];
  for (const s of segs) {
    s.text.split(" ").forEach((part, k) => {
      if (k > 0) words.push([]);
      if (part) words[words.length - 1]!.push({ text: part, bold: s.bold });
    });
  }
  const font = (bold?: boolean) => doc.setFont("helvetica", bold ? "bold" : "normal");
  const wordW = (w: CartaSegmento[]) =>
    w.reduce((acc, r) => {
      font(r.bold);
      return acc + doc.getTextWidth(r.text);
    }, 0);
  font(false);
  const spaceW = doc.getTextWidth(" ");

  const lines: CartaSegmento[][][] = [];
  let line: CartaSegmento[][] = [];
  let lineW = 0;
  for (const w of words.filter((w) => w.length)) {
    const ww = wordW(w);
    if (line.length && lineW + spaceW + ww > width) {
      lines.push(line);
      line = [];
      lineW = 0;
    }
    lineW += (line.length ? spaceW : 0) + ww;
    line.push(w);
  }
  if (line.length) lines.push(line);

  lines.forEach((ln, k) => {
    const widths = ln.map(wordW);
    const total = widths.reduce((a, b) => a + b, 0);
    const last = k === lines.length - 1;
    const gap = !last && ln.length > 1 ? (width - total) / (ln.length - 1) : spaceW;
    let cx = x;
    ln.forEach((w, n) => {
      for (const r of w) {
        font(r.bold);
        doc.text(r.text, cx, y);
        cx += doc.getTextWidth(r.text);
      }
      cx += n < ln.length - 1 ? gap : 0;
    });
    y += lineH;
  });
  font(false);
  return y;
}

/** Cartas de autorización (carta, vertical): logo, fecha, destinatario, asunto y firma. */
async function downloadCartaPdf(opts: {
  carta: Carta;
  logoUrl?: string | null | undefined;
  /** Firma del trabajador (PNG data URL). */
  firma?: string | null | undefined;
  fileName: string;
  output?: PdfOutput | undefined;
}): Promise<boolean> {
  const { carta: c } = opts;
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "letter" });

  const pageW = doc.internal.pageSize.getWidth();
  const mx = 30;
  const innerW = pageW - mx * 2;
  const lh = 5.2;
  let y = 13;

  doc.setTextColor(0);
  doc.setDrawColor(0);
  doc.setLineWidth(0.2);

  /* Encabezado: logo de la empresa arriba a la izquierda. */
  if (opts.logoUrl) {
    const img = await loadImage(opts.logoUrl);
    if (img) {
      const scale = Math.min(56 / img.w, 16 / img.h);
      const w = img.w * scale;
      const h = img.h * scale;
      const fmt = img.data.startsWith("data:image/png") ? "PNG" : "JPEG";
      doc.addImage(img.data, fmt, mx, y, w, h);
    }
  }
  /* Posiciones calibradas contra el formato original (carta, mm). */
  y = 48;

  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text(c.fechaLinea, mx, y);
  y += 26;

  for (const l of c.destinatario) {
    doc.setFont("helvetica", l.bold ? "bold" : "normal");
    doc.text(l.text, mx, y);
    y += lh;
  }
  /* El asunto queda a la misma altura sin importar cuántas líneas tenga el destinatario. */
  y = Math.max(127, y + 12);

  doc.setFont("helvetica", "bold");
  doc.text(c.asunto, mx, y);
  y += 23.5;

  doc.setFont("helvetica", "normal");
  doc.text(c.saludo, mx, y);
  y += 11.5;

  y = richParagraph(doc, c.cuerpo, mx, y, innerW, lh + 0.6);
  y += 5.2;

  doc.text(c.agradecimiento, mx, y);
  y += 12;
  doc.text(c.despedida, mx, y);
  y += 30;

  /* Firma del trabajador. */
  const sigW = 70;
  if (opts.firma) {
    const h = 16;
    doc.addImage(opts.firma, "PNG", mx, y - h - 1, Math.min(sigW, (h * 600) / 220), h);
  }
  signatureLine(doc, mx, y, sigW);
  richParagraph(doc, c.pieFirma, mx, y + 5, sigW, lh);

  finishPdf(doc, opts.fileName, opts.output);
  return true;
}

/** Carta de autorización de descuento de días de vacaciones. */
export function downloadDescuentoVacacionesPdf(opts: {
  input: DescuentoVacacionesInput;
  logoUrl?: string | null;
  firma?: string | null;
  fileName?: string;
  output?: PdfOutput;
}): Promise<boolean> {
  return downloadCartaPdf({
    carta: dvCarta(opts.input),
    logoUrl: opts.logoUrl,
    firma: opts.firma,
    fileName: opts.fileName ?? pdfFileName(`Descuento vacaciones ${opts.input.nombre}`),
    output: opts.output,
  });
}

/** Carta de autorización de descuento por días no laborados. */
export function downloadDiasNoLaboradosPdf(opts: {
  input: DiasNoLaboradosInput;
  logoUrl?: string | null;
  firma?: string | null;
  fileName?: string;
  output?: PdfOutput;
}): Promise<boolean> {
  return downloadCartaPdf({
    carta: diasNoLaboradosCarta(opts.input),
    logoUrl: opts.logoUrl,
    firma: opts.firma,
    fileName: opts.fileName ?? pdfFileName(`Dias no laborados ${opts.input.nombre}`),
    output: opts.output,
  });
}

/** Preaviso de modificación de contrato. */
export function downloadContractChangePdf(opts: {
  input: ContractNoticeInput;
  logoUrl?: string | null;
  firma?: string | null;
  output?: PdfOutput;
}): Promise<boolean> {
  return downloadDocumentPdf({
    title: `Preaviso modificacion contrato ${opts.input.nombre}`,
    text: contractChangeBody(opts.input),
    compact: true,
    keepTogetherFrom: ACCEPTANCE_HEADING,
    logoUrl: opts.logoUrl,
    firma: opts.firma,
    output: opts.output,
  });
}

/** Preaviso de terminación de contrato; con la fecha de recibido cuando se firmó por link. */
export function downloadTerminationPdf(opts: {
  input: ContractNoticeInput;
  logoUrl?: string | null;
  firma?: string | null;
  signedOn?: string | null;
  output?: PdfOutput;
}): Promise<boolean> {
  return downloadDocumentPdf({
    title: `Preaviso terminacion contrato ${opts.input.nombre}`,
    text: terminationBody(opts.input, opts.signedOn),
    compact: true,
    keepTogetherFrom: RECEIPT_HEADING,
    logoUrl: opts.logoUrl,
    firma: opts.firma,
    output: opts.output,
  });
}

/** Contrato de los conductores; `text` son las cláusulas guardadas en el link cuando ya se compartió. */
export function downloadDriverContractPdf(opts: {
  input: DriverContractInput;
  text?: string;
  logoUrl?: string | null;
  firma?: string | null;
  output?: PdfOutput;
}): Promise<boolean> {
  return downloadDocumentPdf({
    title: `Contrato conductor ${opts.input.nombre}`,
    text: opts.text ?? driverContractBody(opts.input),
    compact: true,
    keepTogetherFrom: driverContractClosing(opts.input),
    logoUrl: opts.logoUrl,
    firma: opts.firma,
    output: opts.output,
  });
}

/** Certificado laboral, con la línea para que firme la empresa. */
export function downloadEmploymentCertificatePdf(opts: { input: EmploymentCertificateInput; logoUrl?: string | null; output?: PdfOutput }): Promise<boolean> {
  return downloadDocumentPdf({
    title: `Certificado laboral ${opts.input.nombre}`,
    text: employmentCertificateBody(opts.input),
    logoUrl: opts.logoUrl,
    output: opts.output,
  });
}
