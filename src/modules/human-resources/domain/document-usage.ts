/** How much each document template is used: its generated PDFs plus the links shared of its special kind. */
import { findSpecialSpec } from "./document-kinds";
import type { TemplateLike } from "./document-types";

export interface TemplateUsage {
  count: number;
  /** ISO day of the last use; null when never used. */
  lastUsed: string | null;
}

const later = (a: string | null, b: string) => (a && a >= b ? a : b);

export function templateUsage(
  templates: ReadonlyArray<TemplateLike & { id: string }>,
  history: ReadonlyArray<{ templateId: string | null; createdAt: string }>,
  shared: ReadonlyArray<{ kind: string; createdAt: string }>,
): Map<string, TemplateUsage> {
  const usage = new Map<string, TemplateUsage>(templates.map((t) => [t.id, { count: 0, lastUsed: null }]));
  const add = (id: string, day: string) => {
    const u = usage.get(id);
    if (u) usage.set(id, { count: u.count + 1, lastUsed: later(u.lastUsed, day) });
  };
  for (const h of history) if (h.templateId) add(h.templateId, h.createdAt);
  // A shared link has no template: it counts for the templates of its special kind.
  for (const t of templates) {
    const key = findSpecialSpec(t)?.key;
    if (key) for (const s of shared) if (s.kind === key) add(t.id, s.createdAt);
  }
  return usage;
}

/** Most used first, then the most recently used, then by name; never-used ones last, by name. */
export function sortByUsage<T extends { id: string; name: string }>(rows: readonly T[], usage: ReadonlyMap<string, TemplateUsage>): T[] {
  const of = (r: T) => usage.get(r.id) ?? { count: 0, lastUsed: null };
  return [...rows].sort((a, b) => of(b).count - of(a).count || (of(b).lastUsed ?? "").localeCompare(of(a).lastUsed ?? "") || a.name.localeCompare(b.name, "es"));
}
