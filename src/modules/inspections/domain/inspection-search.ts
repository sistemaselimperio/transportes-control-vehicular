/**
 * Text search over the checklist of an inspection: which items a typed term points at, by the
 * item's label or by the title of its section ("frenos", "llantas"). Pure: the repository turns the
 * ids into a query over the stored answers.
 */
import { PREOPERATIONAL_CHECKLIST } from "./preoperational-checklist";

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Ids of the checklist items whose label or section title contains `term` (case and accents aside). */
export function checklistItemIdsMatching(term: string): string[] {
  const needle = plain(term.trim());
  if (!needle) return [];
  return PREOPERATIONAL_CHECKLIST.flatMap((section) => {
    const sectionMatches = plain(section.title).includes(needle);
    return section.items.filter((item) => sectionMatches || plain(item.label).includes(needle)).map((item) => item.id);
  });
}
