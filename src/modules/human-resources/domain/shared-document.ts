/** Pure rules of the documents shared by link for the worker to sign. */
import type { LiquidacionInput } from "./liquidation";

/** Where "Enviar a Autentic" sends the person after the PDF is generated (the e-signature service). */
export const AUTENTIC_URL = "https://app.autenticsign.com/#/login";

/** The public signing route the links point to (the page itself belongs to a later step). */
export function signingPath(token: string): string {
  return `/firmar/${token}`;
}

/**
 * The document type of a legacy row: the legacy app read `data.__kind` and ignored the `kind` column.
 * Used by the import only; afterwards `kind` is the single source of truth.
 */
export function legacyKindOf(data: unknown, column: string | null | undefined): string {
  const inData = data && typeof data === "object" ? (data as Record<string, unknown>)["__kind"] : undefined;
  if (typeof inData === "string" && inData !== "") return inData;
  return column ? column : "liquidacion";
}

/** `data` without the legacy `__kind` marker. */
export function stripKind(data: Record<string, unknown>): Record<string, unknown> {
  const { __kind: _kind, ...rest } = data;
  void _kind;
  return rest;
}

/** Only a liquidation the worker has not signed yet can be edited. */
export function isEditableShared(row: { kind: string; signedAt: Date | string | null }): boolean {
  return row.kind === "liquidacion" && !row.signedAt;
}

/**
 * The liquidation input of a stored link; links shared before some fields existed get their defaults. A link shared
 * before companies were selected by id keeps its `dependenciaKey` and its stored `dependencia` name, which is what
 * `liquidacionLogoPath` still reads to find its logo.
 */
export function liquidationInputFromShared(data: Record<string, unknown>): LiquidacionInput {
  const stored = (data.input ?? {}) as Partial<LiquidacionInput>;
  return {
    empresaId: null,
    divCesantias: 360,
    divIntereses: 360,
    divPrima: 360,
    divVacaciones: 720,
    tasaIntereses: 0.12,
    valorCesantias: null,
    observaciones: "",
    ...stored,
  } as LiquidacionInput;
}
