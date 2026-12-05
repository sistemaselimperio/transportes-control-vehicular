/** Matches the client name printed on a remission against the clients catalog. Pure: code decides, not the AI. */
import { searchKey } from "@/modules/shared/domain/search-key";

/** Shorter keys would match too many names ("Ana" inside "Ana María"). */
const MIN_PARTIAL_KEY = 4;

/**
 * The id of the client the printed name refers to, or null when there is none or it is ambiguous. Case,
 * accents, spaces and punctuation are ignored. An exact name wins; otherwise the printed name may carry
 * something extra ("... S.A.S.") or be a part of the catalog name, but only when exactly one client fits.
 */
export function matchClientByName(printed: string | null, clients: ReadonlyArray<{ id: number; name: string }>): number | null {
  const key = searchKey(printed ?? "");
  if (key === "") return null;
  const keyed = clients.map((c) => ({ id: c.id, key: searchKey(c.name) })).filter((c) => c.key !== "");

  const exact = keyed.filter((c) => c.key === key);
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return null;

  const partial = keyed.filter(
    (c) => (c.key.length >= MIN_PARTIAL_KEY && key.includes(c.key)) || (key.length >= MIN_PARTIAL_KEY && c.key.includes(key)),
  );
  return partial.length === 1 ? partial[0].id : null;
}
