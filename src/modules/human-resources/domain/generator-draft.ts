/** What the document generator was doing, kept in the browser so a reload, a closed tab or a redeploy does not lose the work. */
export interface GeneratorDraft {
  templateId: string;
  employeeId: string;
  /** Temporary extra text and where it goes ("start", "end" or a line index). */
  extra: string;
  extraPos: string;
  /** The edits of a special document's form, for this template and employee; undefined when none. */
  input: unknown;
  savedAt: string;
}

/** A draft older than this is stale: the employee data or the template may have changed. */
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const DRAFT_STORAGE_KEY = "hr:document-draft:v1";

/** The stored value, or null when there is nothing worth keeping (no template chosen). */
export function serializeDraft(draft: GeneratorDraft): string | null {
  return draft.templateId ? JSON.stringify(draft) : null;
}

interface Known {
  templateIds: ReadonlySet<string>;
  employeeIds: ReadonlySet<string>;
}

const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);

/** Reads a stored draft; null when it is missing, malformed, stale or its template was deleted. A deleted employee is forgotten with their form edits. */
export function parseDraft(raw: string | null, now: Date, known: Known): GeneratorDraft | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;

  const templateId = str(v.templateId, "");
  if (!templateId || !known.templateIds.has(templateId)) return null;

  const savedAt = new Date(str(v.savedAt, ""));
  if (Number.isNaN(savedAt.getTime()) || now.getTime() - savedAt.getTime() > DRAFT_MAX_AGE_MS) return null;

  const employeeId = str(v.employeeId, "");
  const employeeKnown = employeeId !== "" && known.employeeIds.has(employeeId);

  return {
    templateId,
    employeeId: employeeKnown ? employeeId : "",
    extra: str(v.extra, ""),
    extraPos: str(v.extraPos, "end"),
    input: employeeKnown ? v.input : undefined,
    savedAt: savedAt.toISOString(),
  };
}
