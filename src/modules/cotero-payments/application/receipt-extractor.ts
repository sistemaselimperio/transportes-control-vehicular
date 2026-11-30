/**
 * Port that reads the receipts on a photo of a page (an AI model behind it), with the shape of its
 * answer and the prompt. The model fills every field; what it cannot read is null (or an empty list).
 */
import { z } from "zod";
import { parseColombianDate } from "../domain/parse-date";
import { RECEIPT_PAY_UNITS, type ReceiptPayUnit } from "../domain/pay-unit";
import type { ReceiptDraft } from "../domain/receipt-rules";
import { CoteroError } from "../domain/settlement-rules";

export const extractedReceiptSchema = z.object({
  /** The consecutive number as written ("T 0248"). */
  receiptNumber: z.string().nullable(),
  /** DD/MM/YYYY as written. */
  date: z.string().nullable(),
  destination: z.string().nullable(),
  remissions: z.array(z.string()),
  /** Always in tons: kilograms are converted by the model. Null when the box counts bags. */
  tons: z.number().nullable(),
  /** The number of bags when the box says bags ("350 bultos", "153.5 bultos": half bags exist); never converted from or to tons. */
  bags: z.number().nullable(),
  /**
   * What the TOTAL box counts: "bag" when it says bultos, "ton" when it says tons or kilos, "fixed" when it holds
   * a money amount instead of a quantity (a flat payment), null with no unit word.
   */
  unit: z.enum(RECEIPT_PAY_UNITS).nullable(),
  vehiclePlate: z.string().nullable(),
  trailerPlate: z.string().nullable(),
  coteroName: z.string().nullable(),
  /** The cédula written next to the signature. */
  coteroDocument: z.string().nullable(),
  driverName: z.string().nullable(),
  /** The LIQUIDACIÓN in whole Colombian pesos. */
  amount: z.number().nullable(),
});

export const extractionSchema = z.object({ receipts: z.array(extractedReceiptSchema) });

export type ExtractedReceipt = z.infer<typeof extractedReceiptSchema>;
export type ExtractionOutput = z.infer<typeof extractionSchema>;

/** One page rendered for reading: a sharp JPEG, not the stored file. */
export interface ReceiptImage {
  mimeType: "image/jpeg";
  data: Buffer;
}

export interface ReceiptExtractor {
  extract(image: ReceiptImage): Promise<ExtractionOutput>;
}

/** The AI is not set up (no API key): the user is told, nothing is logged as a failure. */
export class ExtractorNotConfiguredError extends Error {}

/** The model failed, refused or answered something unusable. */
export class ExtractionFailedError extends Error {}

export const EXTRACTION_PROMPT = `Eres un asistente administrativo de una empresa de transporte en Colombia. Lees fotos de hojas con recibos de caja menor escritos a mano ("RECIBO DE CAJA MENOR") con los que se paga a los coteros por descargar un vehículo, y devuelves un recibo por cada formato que veas. Una hoja puede traer uno o varios recibos.

Campos de cada recibo:
- "receiptNumber": el consecutivo impreso o escrito, como "T 0248" o "T 428". Cópialo tal cual.
- "date": la fecha (DÍA / MES / AÑO) como DD/MM/AA o DD/MM/AAAA. Copia el año exactamente como está escrito: si dice "26", devuelve "26" (no lo completes ni lo adivines, por ejemplo "27/11/26").
- "destination": el "DESTINO DE DESCARGUE".
- "remissions": los números de remisión ("NÚMERO DE REMISIÓN"). Puede haber varios, por ejemplo "44092 une 440493-440491" son "44092", "440493" y "440491". Una lista vacía si no hay.
- "tons": el "TOTAL DE TONELADAS" como número en TONELADAS. En este formato el punto separa los decimales de las toneladas ("33.213" es 33.213 toneladas). Si está escrito en kilos (por ejemplo "12.880 Kg"), conviértelo a toneladas (12.88). Si el recuadro dice bultos, "tons" es null. Si el recuadro trae un valor en pesos en lugar de una cantidad (por ejemplo "$ 250.000"), "tons" es null.
- "bags": si el recuadro de total dice bultos (por ejemplo "350 bultos", "350 Bto" o "350 B"), el número de bultos; puede traer media unidad ("153.5 bultos" o "153 ½" es 153.5). Si hay un solo punto o coma seguido de exactamente tres dígitos, separa miles ("1.250" es 1250); si lo siguen uno o dos dígitos, es el decimal ("153.5" es 153.5). Null en cualquier otro caso. Nunca conviertas bultos a toneladas ni toneladas a bultos.
- "unit": la unidad que trae el recuadro de total: "bag" si dice bultos (Bto, B), "ton" si dice toneladas, ton, t, kilos o kg, "fixed" si el recuadro trae un valor en pesos (por ejemplo "$ 250.000", con el signo $ o escrito como dinero) en lugar de una cantidad, es decir un pago fijo por un trabajo puntual (a menudo con placa "Particular"), y null si el número viene sin ninguna palabra de unidad (entonces léelo como toneladas, como siempre). Con "fixed", "tons" y "bags" son null.
- "vehiclePlate": la "PLACA DEL VEHÍCULO": 3 letras y 3 números ("ABC123").
- "trailerPlate": la "PLACA DEL TRAILER", por ejemplo "R 21396". Null si está vacía.
- "coteroName": el "NOMBRE COTERO".
- "coteroDocument": la cédula escrita junto a la FIRMA del cotero, solo dígitos (por ejemplo 1056507092). Null si no aparece.
- "driverName": el "NOMBRE DEL CONDUCTOR".
- "amount": la "LIQUIDACIÓN" en pesos colombianos como número entero. Los puntos y los apóstrofes separan miles ("$325'498" es 325498 y "$126.224" es 126224).

Reglas:
- La letra es a mano y en español de Colombia: léela con cuidado, pero nunca inventes datos. Lo que no puedas leer con seguridad es null (o una lista vacía en "remissions").
- No copies un dato de un recibo a otro: cada recibo se lee por separado.
- Si la imagen no tiene recibos, devuelve "receipts" vacío.`;

const optional = (text: string | null) => text ?? "";

/** What the model read as the text of the review form (the same strings a person would type). */
export function toDraft(item: ExtractedReceipt): ReceiptDraft {
  // A flat payment has no quantity: whatever the model put in the tons or bags is dropped.
  const fixed = item.unit === "fixed";
  return {
    receiptNumber: optional(item.receiptNumber),
    date: parseColombianDate(optional(item.date)),
    destination: optional(item.destination),
    remissions: item.remissions.join(" "),
    tons: fixed || item.tons === null ? "" : String(item.tons),
    bags: fixed || item.bags === null ? "" : String(item.bags),
    // What the sheet shows; the import header has the last word, except over a fixed value (see `applyImportCotero`).
    payUnit: item.unit === "bag" ? "bag" : fixed ? "fixed" : "ton",
    vehiclePlate: optional(item.vehiclePlate),
    trailerPlate: optional(item.trailerPlate),
    coteroName: optional(item.coteroName),
    coteroDocument: optional(item.coteroDocument),
    driverName: optional(item.driverName),
    amount: item.amount === null ? "" : String(item.amount),
    // The model never decides this: a person marks a vehicle as private.
    privateVehicle: false,
  };
}

/**
 * Reads the receipts of one page image; failures become messages meant for the user. `readUnits` says, per
 * draft, the unit its sheet showed (null when the total box had no unit word), to warn when the import's
 * header unit disagrees (never for a fixed value).
 */
export async function extractReceiptDrafts(
  extractor: ReceiptExtractor,
  image: ReceiptImage,
): Promise<{ drafts: ReceiptDraft[]; readUnits: Array<ReceiptPayUnit | null> }> {
  try {
    const output = await extractor.extract(image);
    return { drafts: output.receipts.map(toDraft), readUnits: output.receipts.map((r) => r.unit) };
  } catch (e) {
    if (e instanceof ExtractorNotConfiguredError) throw new CoteroError("La lectura con IA no está configurada.");
    console.error("receipt extraction failed", e);
    throw new CoteroError("No se pudo leer la hoja con IA. Intenta de nuevo o agrega los recibos a mano.");
  }
}
