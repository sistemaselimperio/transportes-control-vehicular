import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import { sniffFileKind } from "@/modules/shared/domain/file-kind";
import type { SigningPorts } from "../application/signing-commands";
import { logoExtension } from "../domain/company";
import { isSigningLinkExpired, type SigningRow } from "../domain/signing";

const { sharedLiquidations } = schema;

/** A logo bigger than this is not inlined into the page. */
const MAX_INLINE_LOGO_BYTES = 1_000_000;

/** The link of a token with the logo path; only the columns the page needs (never the ids or the author). */
export async function findSigningRow(token: string): Promise<(SigningRow & { logoPath: string | null }) | null> {
  const [row] = await db
    .select({
      kind: sharedLiquidations.kind,
      employeeName: sharedLiquidations.employeeName,
      data: sharedLiquidations.data,
      firma: sharedLiquidations.firma,
      signedAt: sharedLiquidations.signedAt,
      createdAt: sharedLiquidations.createdAt,
      linkRenewedAt: sharedLiquidations.linkRenewedAt,
      logoPath: sharedLiquidations.logoPath,
    })
    .from(sharedLiquidations)
    .where(eq(sharedLiquidations.token, token))
    .limit(1);
  return row ?? null;
}

/**
 * The logo of one link as a data URL, read from storage on the server: the guarded HR logo routes stay
 * private and the page needs no public file route. Null for a PDF logo, a missing or oversized file, or
 * anything that is not an image.
 */
export async function loadInlineLogo(path: string | null): Promise<string | null> {
  if (!path || logoExtension(path) === "pdf") return null;
  try {
    const data = await supabaseFileStorage.get(path);
    if (!data || data.length > MAX_INLINE_LOGO_BYTES) return null;
    const kind = sniffFileKind(data);
    if (!kind?.mimeType.startsWith("image/")) return null;
    return `data:${kind.mimeType};base64,${data.toString("base64")}`;
  } catch {
    // A logo that cannot be read must not stop the worker from signing.
    return null;
  }
}

export const signingRepository: SigningPorts = {
  async signUnsigned(token, firma, createdAfter) {
    // One statement: of two simultaneous signatures only the first one finds the row still unsigned, and a link past its hour (counted from its last renewal) matches nothing.
    const rows = await db
      .update(sharedLiquidations)
      .set({ firma, signedAt: new Date() })
      .where(and(eq(sharedLiquidations.token, token), isNull(sharedLiquidations.signedAt), gt(sql`coalesce(${sharedLiquidations.linkRenewedAt}, ${sharedLiquidations.createdAt})`, createdAfter)))
      .returning({ id: sharedLiquidations.id });
    return rows.length > 0;
  },
  async status(token) {
    const [row] = await db
      .select({ signedAt: sharedLiquidations.signedAt, createdAt: sharedLiquidations.createdAt, linkRenewedAt: sharedLiquidations.linkRenewedAt })
      .from(sharedLiquidations)
      .where(eq(sharedLiquidations.token, token))
      .limit(1);
    if (!row) return "missing";
    if (isSigningLinkExpired(row.createdAt, new Date(), row.linkRenewedAt)) return "expired";
    return row.signedAt ? "signed" : "open";
  },
};
