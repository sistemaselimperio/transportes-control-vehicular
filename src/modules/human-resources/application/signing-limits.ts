import { createRateLimiter } from "@/lib/rate-limit";

// A worker opens the link a few times and signs once; a yard or an office shares one address, so the
// budgets leave room for several people but stop a script from guessing tokens or flooding the table.
export const signingLoads = createRateLimiter({ windowMs: 10 * 60_000, max: 60 });
export const signingAttempts = createRateLimiter({ windowMs: 10 * 60_000, max: 10 });
