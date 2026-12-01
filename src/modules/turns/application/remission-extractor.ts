/**
 * Port that reads a remission (a photo or the first page of a PDF, with an AI model behind it): the
 * shape of its answer and the prompt. What the model cannot read is null; the user reviews everything
 * before a request is created.
 */
import { z } from "zod";
import { collapseWhitespace } from "@/modules/shared/domain/search-key";
import { normalizeRemissionNumber, parseWeightKg } from "../domain/remission";
import { TurnError } from "../domain/turn-error";

export const extractionSchema = z.object({
  /** Series and number as printed in the header ("CEM - 320"). */
  remissionNumber: z.string().nullable(),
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

export const EXTRACTION_PROMPT = `Eres un asistente administrativo de una empresa de transporte en Colombia. Lees la foto o el PDF de una remisión de la "Comercializadora El Imperio" (cemento) y devuelves tres datos.

Campos:
- "remissionNumber": el número de la remisión, que está arriba a la derecha después de "REMISION ... No:", por ejemplo "CEM - 320" o "RM3 - 38704". Cópialo tal cual lo ves (serie y número); no lo inventes. El sistema lo normaliza solo ("CEM - 320" pasa a "CEM-320").
- "address": a dónde va la carga, copiando TODO el texto completo, palabra por palabra, sin resumir ni recortar nada (incluye teléfonos, contactos y referencias). Si hay una observación que indica la entrega, como "ENTREGA EN CHIQUINQUIRA CONTACTO DE ENTREGA 3133983801", copia la observación entera, incluidas las líneas que la continúan debajo. Si no hay una observación de entrega, copia la "Direccion" del adquiriente y las líneas que la siguen (por ejemplo la ciudad: "CALLE 2N 6-25 REINA" y debajo "Chiquinquirá - Boyacá"). Respeta los saltos de línea de la hoja: cada renglón impreso va en su propia línea, separada con "\n". Una observación que solo nombra al conductor no es una dirección. Null si no hay ninguna.
- "weightKg": el TOTAL impreso en kilogramos como número, que aparece abajo en la hoja ("4,200.00 kg" o "Peso : 5,000.00 kg"). En este formato la coma separa los miles y el punto los decimales: "4,200.00 kg" es 4200 y "5,000.00 kg" es 5000. Usa el total impreso; no sumes las líneas de la columna KILOS ni lo calcules. Null si no aparece un total.

Reglas:
- Lee con cuidado, pero nunca inventes datos. Lo que no puedas leer con seguridad es null.
- Si la imagen no es una remisión, devuelve todo en null.`;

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
  address: string;
  /** Kilograms, as text for the input; blank when unreadable. */
  weightKg: string;
}

export function toRemissionDraft(item: ExtractedRemission): RemissionDraft {
  const weight = item.weightKg === null ? null : parseWeightKg(String(item.weightKg));
  return {
    remissionNumber: item.remissionNumber === null ? "" : (normalizeRemissionNumber(item.remissionNumber) ?? ""),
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
