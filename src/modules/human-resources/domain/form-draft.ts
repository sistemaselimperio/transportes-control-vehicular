/** The typed values of a form, kept in the browser so a reload or a redeploy does not lose them. */
export type FormDraftValues = Record<string, string>;

/** A draft older than this is stale and is dropped. */
export const FORM_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** The stored value, or null when nothing was typed yet. */
export function serializeFormDraft(values: FormDraftValues, now: Date): string | null {
  if (!Object.values(values).some((v) => v.trim() !== "")) return null;
  return JSON.stringify({ savedAt: now.toISOString(), values });
}

/** Reads a stored draft; null when it is missing, malformed or stale. Non-string values are ignored. */
export function parseFormDraft(raw: string | null, now: Date): FormDraftValues | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { savedAt, values } = value as { savedAt?: unknown; values?: unknown };
  const at = typeof savedAt === "string" ? new Date(savedAt) : null;
  if (!at || Number.isNaN(at.getTime()) || now.getTime() - at.getTime() > FORM_DRAFT_MAX_AGE_MS) return null;
  if (typeof values !== "object" || values === null || Array.isArray(values)) return null;
  const out: FormDraftValues = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "string") out[k] = v;
  return out;
}
