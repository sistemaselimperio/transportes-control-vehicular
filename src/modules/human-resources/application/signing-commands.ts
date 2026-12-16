/**
 * The command of the public signing page. Open to anyone with the link, so it trusts nothing: the
 * token and the image are validated again here and the write is a single atomic UPDATE.
 */
import { SIGNING_LINK_TTL_MS, parseSignature, parseSigningToken } from "../domain/signing";

export interface SigningPorts {
  /** Stores the signature only while the link is unsigned and was created or last renewed after `createdAfter`; false when no row changed. */
  signUnsigned(token: string, firma: string, createdAfter: Date): Promise<boolean>;
  /** Why a link did not take a signature: it is gone, already signed, past its hour, or still open. */
  status(token: string): Promise<SigningLinkStatus>;
}

export type SigningLinkStatus = "missing" | "signed" | "expired" | "open";

export type SignResult = { ok: true } | { ok: false; reason: "invalid" | "already_signed" | "not_found" | "expired" };

export function createSigningCommands({ ports, now = () => new Date() }: { ports: SigningPorts; now?: () => Date }) {
  return {
    async sign(rawToken: unknown, rawFirma: unknown): Promise<SignResult> {
      const token = parseSigningToken(rawToken);
      const firma = parseSignature(rawFirma);
      if (!token || !firma) return { ok: false, reason: "invalid" };
      const createdAfter = new Date(now().getTime() - SIGNING_LINK_TTL_MS);
      if (await ports.signUnsigned(token, firma, createdAfter)) return { ok: true };
      // Nothing changed: the link is gone, was signed already (a signature that landed first wins) or is past its hour.
      const status = await ports.status(token);
      if (status === "missing") return { ok: false, reason: "not_found" };
      if (status === "expired") return { ok: false, reason: "expired" };
      return { ok: false, reason: "already_signed" };
    },
  };
}
