import type { TabItem } from "@/components/app/tab-bar";

export type HistoryTab = "preoperacionales" | "parte-diario" | "bitacora";

/** Top-level tabs of the vehicle file's Historial section, in display order. */
export const HISTORY_TABS: ReadonlyArray<TabItem<HistoryTab>> = [
  { key: "preoperacionales", label: "Preoperacionales" },
  { key: "parte-diario", label: "Parte diario" },
  { key: "bitacora", label: "Bitácora" },
];

/** Rows each Historial list shows; a list that reaches it may have more behind "Ver todos". */
export const HISTORY_LIMIT = 10;

/** Longest search text kept. */
export const HISTORY_SEARCH_MAX = 100;

/** Reads the `buscar` search param: trimmed, single-spaced and capped; empty means no search. */
export function parseHistorySearch(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value;
  return (v ?? "").replace(/\s+/g, " ").trim().slice(0, HISTORY_SEARCH_MAX).trim();
}

/** The query string (no leading `?`) of the file page for a tab and search, keeping any other param. */
export function historyQuery(current: string, next: { tab: HistoryTab; search: string }): string {
  const params = new URLSearchParams(current);
  params.set("historial", next.tab);
  if (next.search) params.set("buscar", next.search);
  else params.delete("buscar");
  return params.toString();
}

/** Reads the `historial` search param; anything unknown means the bitácora. */
export function parseHistoryTab(value: string | string[] | undefined): HistoryTab {
  const v = Array.isArray(value) ? value[0] : value;
  return HISTORY_TABS.find((t) => t.key === v)?.key ?? "bitacora";
}
