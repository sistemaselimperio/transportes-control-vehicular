/**
 * The command of the public signing page. Open to anyone with the link, so it trusts nothing: the
 * token and the image are validated again here and the write is a single atomic UPDATE.
 */
import { parseSignature, parseSigningToken } from "../domain/signing";

export interface SigningPorts {
  /** Stores the signature only while the link is unsigned; false when no row changed. */
  signUnsigned(token: string, firma: string): Promise<boolean>;
  exists(token: string): Promise<boolean>;
}

export type SignResult = { ok: true } | { ok: false; reason: "invalid" | "already_signed" | "not_found" };

export function createSigningCommands({ ports }: { ports: SigningPorts }) {
  return {
    async sign(rawToken: unknown, rawFirma: unknown): Promise<SignResult> {
      const token = parseSigningToken(rawToken);
      const firma = parseSignature(rawFirma);
      if (!token || !firma) return { ok: false, reason: "invalid" };
      if (await ports.signUnsigned(token, firma)) return { ok: true };
      // Nothing changed: either it was signed already (a signature that landed first wins) or the link is gone.
      return { ok: false, reason: (await ports.exists(token)) ? "already_signed" : "not_found" };
    },
  };
}
