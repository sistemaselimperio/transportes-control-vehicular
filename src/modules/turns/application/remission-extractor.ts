/**
 * Port that reads a remission or a transfer between warehouses (a photo or the first page of a PDF, with
 * an AI model behind it): the shape of its answer and the prompt. What the model cannot read is null; the
 * user reviews everything before a request is created.
 */
import { z } from "zod";
import { collapseWhitespace } from "@/modules/shared/domain/search-key";
import { normalizeRemissionNumber, parseWeightKg } from "../domain/remission";
import { TurnError } from "../domain/turn-error";

export const extractionSchema = z.object({
  /** Series and number as printed in the header ("CEM - 320"). */
  remissionNumber: z.string().nullable(),
  /** The name of the buyer (the client) printed in the box at the top left. */
  clientName: z.string().nullable(),
  /** Where the load goes. */
  address: z.string().nullable(),
  /** The printed TOTAL weight in kilograms. */
  weightKg: z.number().nullable(),
});

export type ExtractedRemission = z.infer<typeof extractionSchema>;

/** One page rendered for reading: a sharp JPEG, not the stored file. */
export interface RemissionImage {
  mimeType: "image/jpeg";
  data: Buffer;
}

export interface RemissionExtractor {
  extract(image: RemissionImage): Promise<ExtractedRemission>;
}

/** The AI is not set up (no API key): the user is told, nothing is logged as a failure. */
export class ExtractorNotConfiguredError extends Error {}

/** The model failed, refused or answered something unusable. */
export class ExtractionFailedError extends Error {}

export const EXTRACTION_PROMPT = `Eres un asistente administrativo de una empresa de transporte en Colombia. Lees la foto o el PDF de un documento de la "Comercializadora El Imperio" y devuelves cuatro datos. El documento puede ser:
- Una remisión (venta a un cliente): dice "REMISION ... No:" arriba a la derecha.
- Un traslado entre bodegas de la misma empresa: dice "ORDEN DE TRASLADO ENTRE BODEGAS No:", "TRASLADO BODEGA ESTACION (SALIDAS) No:" u otro título con "TRASLADO" arriba a la derecha. Es igual de válido que una remisión.

Campos:
- "remissionNumber": el número del documento, que está arriba a la derecha después (o debajo) de "REMISION ... No:" o "... TRASLADO ... No:", por ejemplo "CEM - 320" o "RM3 - 38704" en una remisión y "TO1 - 1200" o "TB9 - 7040" en un traslado. No lo confundas con el código que empieza por "_" impreso al lado. Cópialo tal cual lo ves (serie y número); no lo inventes. El sistema lo normaliza solo ("CEM - 320" pasa a "CEM-320").
- "clientName": el nombre del adquiriente (el cliente), que está en el recuadro de arriba a la izquierda, en el campo "Cliente" o "Adquiriente" (la razón social o el nombre de la persona), encima de la dirección. Cópialo tal cual, en una sola línea, sin el NIT ni el teléfono y sin la etiqueta. No uses el nombre de la empresa que emite la remisión ("Comercializadora El Imperio"). Null si no lo ves.
- "address": la dirección del adquiriente, que está en el recuadro de arriba a la izquierda en el campo "Direccion". Copia TODO el texto de ese campo palabra por palabra, incluidas las líneas que siguen debajo (normalmente la ciudad y el departamento), sin resumir ni recortar nada. Respeta los saltos de línea de la hoja: cada renglón impreso va en su propia línea, separada con "\n". Por ejemplo, si ves "Direccion  CALLE 2N 6-25 REINA" y debajo "Chiquinquirá - Boyacá", devuelve "CALLE 2N 6-25 REINA\nChiquinquirá - Boyacá". No incluyas la etiqueta "Direccion" ni el teléfono ("Tel."). No uses las OBSERVACIONES para este campo. Null si no hay dirección.
- "weightKg": el TOTAL impreso en kilogramos como número, que aparece abajo en la hoja ("4,200.00 kg" o "Peso : 5,000.00 kg"). En este formato la coma separa los miles y el punto los decimales: "4,200.00 kg" es 4200 y "5,000.00 kg" es 5000. Usa el total impreso; no sumes las líneas de la columna KILOS ni lo calcules. Null si no aparece un total.

Reglas:
- Lee con cuidado, pero nunca inventes datos. Lo que no puedas leer con seguridad es null.
- En un traslado solo se lee "remissionNumber"; "clientName", "address" y "weightKg" son null. No tiene cliente ni dirección, y el total de la columna CANT, aunque esté junto a la palabra "Peso", es la cantidad de bultos, nunca kilogramos.
- Si la imagen no es una remisión ni un traslado, devuelve todo en null.`;

/** Keeps the printed line breaks: each line with its spaces collapsed, blank lines dropped. */
function tidyLines(text: string): string {
  return text
    .split(/\r?\n/)
    .map(collapseWhitespace)
    .filter((line) => line !== "")
    .join("\n");
}

/** What the model read as the strings of the review form (the same a person would type). */
export interface RemissionDraft {
  /** Normalized ("CEM-320"); blank when unreadable. */
  remissionNumber: string;
  /** The printed name of the client, on one line; blank when unreadable. */
  clientName: string;
  address: string;
  /** Kilograms, as text for the input; blank when unreadable. */
  weightKg: string;
}

export function toRemissionDraft(item: ExtractedRemission): RemissionDraft {
  const weight = item.weightKg === null ? null : parseWeightKg(String(item.weightKg));
  return {
    remissionNumber: item.remissionNumber === null ? "" : (normalizeRemissionNumber(item.remissionNumber) ?? ""),
    clientName: collapseWhitespace(item.clientName ?? ""),
    address: tidyLines(item.address ?? ""),
    weightKg: weight === null ? "" : String(weight),
  };
}

/** Reads one remission image; failures become messages meant for the user. */
export async function extractRemissionDraft(extractor: RemissionExtractor, image: RemissionImage): Promise<RemissionDraft> {
  try {
    return toRemissionDraft(await extractor.extract(image));
  } catch (e) {
    if (e instanceof ExtractorNotConfiguredError) throw new TurnError("La lectura con IA no está configurada.");
    console.error("remission extraction failed", e);
    throw new TurnError("No se pudo leer la remisión con IA. Intenta de nuevo o ingresa los datos a mano.");
  }
}
