/**
 * Read of the public signing page. No session: the token is the only credential, so everything fails
 * the same way ("Enlace no disponible") and the reads are limited per address.
 */
import { headers } from "next/headers";
import { clientIp } from "@/lib/rate-limit";
import { buildSigningView, isSigningLinkExpired, parseSigningToken, type SigningView } from "../domain/signing";
import { findSigningRow, loadInlineLogo } from "../infrastructure/signing-repository";
import { signingLoads } from "./signing-limits";

export type SigningPage = { status: "ok"; view: SigningView } | { status: "unavailable" } | { status: "expired" } | { status: "limited" };

export async function getSigningPage(rawToken: string): Promise<SigningPage> {
  if (!signingLoads.hit(clientIp(await headers()))) return { status: "limited" };
  const token = parseSigningToken(rawToken);
  if (!token) return { status: "unavailable" };
  try {
    const row = await findSigningRow(token);
    if (!row) return { status: "unavailable" };
    // Past its hour a link can be neither viewed nor signed, signed or not.
    if (isSigningLinkExpired(row.createdAt, new Date(), row.linkRenewedAt)) return { status: "expired" };
    const view = buildSigningView(row, await loadInlineLogo(row.logoPath));
    return view ? { status: "ok", view } : { status: "unavailable" };
  } catch (e) {
    // Never log the row or the token: only that the read failed.
    console.error("signing page read failed", e instanceof Error ? e.message : "unknown error");
    return { status: "unavailable" };
  }
}
