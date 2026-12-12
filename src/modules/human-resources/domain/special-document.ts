/** The contract of the special documents (their own form, preview and PDF), without the screen parts. */
import type { TemplateLike } from "./document-types";

/** The first registered type wins when several templates match. */
export function findSpecialDoc<D extends { matches: (t: TemplateLike) => boolean }>(docs: readonly D[], template: TemplateLike): D | undefined {
  return docs.find((d) => d.matches(template));
}

/** The signable document that corresponds to the `kind` stored in a signing link. */
export function findSignableDoc<D extends { key: string; share?: unknown }>(docs: readonly D[], kind: string): D | undefined {
  return docs.find((d) => d.key === kind && d.share);
}
