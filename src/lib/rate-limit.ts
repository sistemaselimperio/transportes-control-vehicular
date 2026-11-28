/**
 * Fixed-window rate limiter kept in process memory. Enough for the single Dokploy container; with
 * several instances each one would keep its own counts.
 */
export function createRateLimiter(options: { windowMs: number; max: number; maxKeys?: number; now?: () => number }) {
  const { windowMs, max, maxKeys = 10_000, now = Date.now } = options;
  const hits = new Map<string, { count: number; resetAt: number }>();

  function prune(at: number) {
    for (const [key, entry] of hits) if (entry.resetAt <= at) hits.delete(key);
    // Still full: drop the oldest keys (Map keeps insertion order) so memory stays bounded.
    for (const key of hits.keys()) {
      if (hits.size < maxKeys) break;
      hits.delete(key);
    }
  }

  return {
    /** Counts one hit for the key; `false` when the key is over its budget for this window. */
    hit(key: string): boolean {
      const at = now();
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= at) {
        if (!entry && hits.size >= maxKeys) prune(at);
        hits.delete(key);
        hits.set(key, { count: 1, resetAt: at + windowMs });
        return true;
      }
      entry.count += 1;
      return entry.count <= max;
    },
    size: () => hits.size,
  };
}

/**
 * The client address as the closest proxy (Traefik) saw it: the last `x-forwarded-for` entry is the
 * one it appended; earlier entries come from the client and can be forged.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",").map((ip) => ip.trim()).filter(Boolean);
  return forwarded?.at(-1) || headers.get("x-real-ip")?.trim() || "unknown";
}
