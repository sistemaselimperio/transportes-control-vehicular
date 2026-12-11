/**
 * Reads of the daily cash boxes. Never cached and never shared: every read re-checks that the
 * session user owns the daily cash (flag) or is a member of an owner's chain, and is scoped to that
 * one shared chain. Each sheet says whether the user may edit or reopen it. The carried balances
 * are derived on every read, so editing an older box flows to the later ones.
 */
import { canEditBox, canReopenBox } from "@/lib/permissions";
import { requireDailyCash } from "@/lib/session";
import { computeBoxChain, type BoxFigures } from "../domain/box-balances";
import { canCloseBox, previousBox } from "../domain/box-rules";
import type { BoxSheet } from "../domain/daily-cash-rows";
import { loadBoxAuthors, loadBoxContents, loadBoxInputs } from "../infrastructure/daily-cash-repository";

/** Every box of the shared chain, in chronological order, with its derived figures. */
export async function listBoxFigures(): Promise<BoxFigures[]> {
  const { access } = await requireDailyCash();
  return computeBoxChain(await loadBoxInputs(access.ownerId));
}

/** One box of the shared chain, with its entries and arqueo; null when it does not exist. */
export async function getBoxSheet(id: number): Promise<BoxSheet | null> {
  const { session, access } = await requireDailyCash();
  const [inputs, contents, authors] = await Promise.all([loadBoxInputs(access.ownerId), loadBoxContents(access.ownerId, id), loadBoxAuthors(access.ownerId)]);
  if (!contents) return null;
  const chain = computeBoxChain(inputs);
  const figures = chain.find((b) => b.id === id);
  const input = inputs.find((b) => b.id === id);
  if (!figures || !input) return null;
  const previous = previousBox(chain, id);
  const author = authors.get(id);
  const createdBy = author?.createdBy ?? null;
  return {
    canEdit: canEditBox(access, session.user.id, createdBy),
    canReopen: canReopenBox(access),
    // Named only when a member created it: the owner's boxes need no byline.
    createdByName: createdBy !== null && createdBy !== access.ownerId ? (author?.createdByName ?? null) : null,
    figures,
    isFirst: previous === null,
    openingBalance: input.openingBalance,
    closeBlockedBy: canCloseBox(chain, id) || previous === null ? null : previous.date,
    entries: contents.entries,
    counts: contents.counts,
  };
}
