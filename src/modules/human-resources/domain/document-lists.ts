/**
 * Pure rules of the lists of the documents page: searching, grouping the base documents, the state of a shared
 * document and which employees / templates can be picked together in the generator.
 */
import { DOC_CATEGORIES, categoryLabel } from "./document-text";

const MAX_PICKABLE = 60;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Whether every word of `term` appears in some of the fields, ignoring case and accents. An empty term matches. */
export function matchesTerm(term: string, fields: ReadonlyArray<string | null | undefined>): boolean {
  const words = fold(term).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(fields.filter(Boolean).join(" "));
  return words.every((w) => haystack.includes(w));
}

/* --------------------------------- base documents --------------------------------- */

export interface TemplateGroup<T> {
  category: string;
  label: string;
  items: T[];
}

/** The templates matching `term` by name, grouped by category: the selector order first, then any other category by label. */
export function groupTemplates<T extends { name: string; category: string }>(templates: readonly T[], term: string): TemplateGroup<T>[] {
  const byCategory = new Map<string, T[]>();
  for (const t of templates) {
    if (!matchesTerm(term, [t.name])) continue;
    byCategory.set(t.category, [...(byCategory.get(t.category) ?? []), t]);
  }
  const rank = (category: string) => {
    const i = DOC_CATEGORIES.findIndex((c) => c.value === category);
    return i === -1 ? DOC_CATEGORIES.length : i;
  };
  return [...byCategory.entries()]
    .map(([category, items]) => ({ category, label: categoryLabel(category), items: [...items].sort((a, b) => a.name.localeCompare(b.name, "es")) }))
    .sort((a, b) => rank(a.category) - rank(b.category) || a.label.localeCompare(b.label, "es"));
}

/* ------------------------------------- history ------------------------------------- */

/** The history rows whose document, employee or cédula match `term`; the order (newest first) is kept. */
export function filterHistory<T extends { templateName: string; employeeName: string; employeeCedula: string | null }>(rows: readonly T[], term: string): T[] {
  return rows.filter((r) => matchesTerm(term, [r.templateName, r.employeeName, r.employeeCedula]));
}

/* --------------------------------- shared documents --------------------------------- */

export type SharedState = "pending" | "signed" | "expired";
export type SharedFilter = "pendientes" | "firmadas" | "todas";
export type SharedPrimaryAction = "copy" | "renew" | "download";

/** A signed document is signed even when its link is past its hour. */
export function sharedState(s: { signedAt: string | null; expired: boolean }): SharedState {
  if (s.signedAt) return "signed";
  return s.expired ? "expired" : "pending";
}

/** The button every row shows: copy the link while it works, renew it once expired, download the signed PDF. */
export function sharedPrimaryAction(state: SharedState): SharedPrimaryAction {
  return state === "signed" ? "download" : state === "expired" ? "renew" : "copy";
}

/** "Pendientes" is everything not signed yet, expired links included (they wait for a renewal). */
export function filterShared<T extends { employeeName: string; kind: string; signedAt: string | null; expired: boolean }>(
  rows: readonly T[],
  filter: SharedFilter,
  term: string,
  kindLabel: (kind: string) => string = (k) => k,
): T[] {
  return rows.filter((s) => {
    if (filter === "pendientes" && s.signedAt) return false;
    if (filter === "firmadas" && !s.signedAt) return false;
    return matchesTerm(term, [s.employeeName, kindLabel(s.kind)]);
  });
}

/* ------------------------------------ generator ------------------------------------ */

/** The employees that can be picked: those of the company of the template (when it has one) matching `term`. */
export function pickableEmployees<E extends { fullName: string; cedula: string; companyId: string | null }>(employees: readonly E[], template: { companyId: string | null } | undefined, term: string): E[] {
  const companyId = template?.companyId ?? null;
  return employees.filter((e) => !companyId || e.companyId === companyId).filter((e) => matchesTerm(term, [e.fullName, e.cedula])).slice(0, MAX_PICKABLE);
}

/** The templates that can be picked: those for every company or for the company of the employee, matching `term`. */
export function pickableTemplates<T extends { name: string; companyId: string | null }>(templates: readonly T[], employee: { companyId: string | null } | undefined, term: string): T[] {
  return templates.filter((t) => !employee || !t.companyId || t.companyId === employee.companyId).filter((t) => matchesTerm(term, [t.name]));
}
