import { createHash, timingSafeEqual } from "node:crypto";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/**
 * Whether an `Authorization: Bearer <key>` header carries the expected key, for machine-to-machine
 * routes. Both sides are hashed first so the buffers have equal length and the comparison takes the
 * same time whatever the key looks like (`timingSafeEqual` requires equal lengths).
 */
export function bearerMatches(header: string | null, expected: string): boolean {
  if (expected === "") return false;
  const match = /^bearer +(\S+)$/i.exec(header?.trim() ?? "");
  if (!match) return false;
  return timingSafeEqual(sha256(match[1]), sha256(expected));
}
