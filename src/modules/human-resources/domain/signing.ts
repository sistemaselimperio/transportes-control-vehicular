/**
 * Rules of the public signing page (/firmar/[token]): what a token and a signature must look like and
 * what the page is allowed to know about a shared document. Pure; the page and the action only add IO.
 */
import { SIGNABLE_KINDS } from "./document-kinds";
import { liquidationInputFromShared } from "./shared-document";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PNG_PREFIX = "data:image/png;base64,";
const BASE64_BODY = /^[A-Za-z0-9+/]+={0,2}$/;

/** Size of the whole data URL, as the legacy app capped it. */
export const MAX_SIGNATURE_CHARS = 500_000;

/** A signing link works for one hour after it is created or last renewed; the expiry is derived from the timestamps, never stored. */
export const SIGNING_LINK_TTL_MS = 60 * 60 * 1000;

/** The instant a link stops working: one hour after its last renewal, or after its creation when it was never renewed. */
export function signingLinkExpiresAt(createdAt: Date | string, renewedAt?: Date | string | null): Date {
  return new Date(new Date(renewedAt ?? createdAt).getTime() + SIGNING_LINK_TTL_MS);
}

/** Whether a link can no longer be viewed or signed at `now`. */
export function isSigningLinkExpired(createdAt: Date | string, now: Date, renewedAt?: Date | string | null): boolean {
  return now.getTime() >= signingLinkExpiresAt(createdAt, renewedAt).getTime();
}

/** An unsigned link past its hour can be renewed (same token, another hour); a signed or still valid one cannot. */
export function canRenewSigningLink(link: { signedAt: Date | string | null; createdAt: Date | string; linkRenewedAt: Date | string | null }, now: Date): boolean {
  return link.signedAt === null && isSigningLinkExpired(link.createdAt, now, link.linkRenewedAt);
}

/** The token of a link (a UUID, lowercased), or null for anything else. */
export function parseSigningToken(input: unknown): string | null {
  return typeof input === "string" && UUID.test(input) ? input.toLowerCase() : null;
}

/** The signature as a PNG data URL within the size limit and with a base64 body, or null. */
export function parseSignature(input: unknown): string | null {
  if (typeof input !== "string" || input.length > MAX_SIGNATURE_CHARS || !input.startsWith(PNG_PREFIX)) return null;
  return BASE64_BODY.test(input.slice(PNG_PREFIX.length)) ? input : null;
}

/** The stored row of a link, as far as the page needs it. */
export interface SigningRow {
  kind: string;
  employeeName: string;
  data: Record<string, unknown>;
  firma: string | null;
  signedAt: Date | string | null;
  createdAt: Date | string;
  /** Set when an expired link was renewed. */
  linkRenewedAt?: Date | string | null;
}

/** What reaches the browser: the document and whether it is signed, nothing else about the link. */
export interface SigningView {
  kind: string;
  employeeName: string;
  data: unknown;
  firma: string | null;
  signed: boolean;
  /** ISO instant of the signature; null while unsigned. */
  signedAt: string | null;
  /** The logo as a data URL (null when the document has none); the HR logo routes stay private. */
  logoUrl: string | null;
}

/** The logo reference (a company id) only serves the HR screen. */
function withoutLogoRef(data: Record<string, unknown>): Record<string, unknown> {
  const { logoRef: _logoRef, ...rest } = data;
  void _logoRef;
  return rest;
}

/** The view of a link, or null when its kind cannot be signed. */
export function buildSigningView(row: SigningRow, logoUrl: string | null): SigningView | null {
  if (!(SIGNABLE_KINDS as readonly string[]).includes(row.kind)) return null;
  // Links shared before some liquidation fields existed get their defaults, as the editor does.
  const data = row.kind === "liquidacion" ? { input: liquidationInputFromShared(row.data), calc: row.data.calc } : withoutLogoRef(row.data);
  return { kind: row.kind, employeeName: row.employeeName, data, firma: row.firma, signed: row.signedAt !== null, signedAt: row.signedAt === null ? null : new Date(row.signedAt).toISOString(), logoUrl };
}
