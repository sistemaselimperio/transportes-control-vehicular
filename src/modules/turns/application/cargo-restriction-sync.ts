/** Looks for new bulletins of the Ministry and reads again the current ones, once a day. */
import { isBulletin, mayBeBulletin, readBulletin, type Bulletin, type RawBulletin } from "../domain/cargo-restriction";
import type { IsoDate } from "@/modules/shared/domain/dates";

/** The search starts here when it has never run: just after the bulletin of October 2026. */
export const FIRST_PUBLICATION = 12_480;
/** Numbers looked at on each side of the last one seen: some are published after higher ones. */
export const SEARCH_SPAN = 40;
/** At once, to go easy on a public site. */
const PARALLEL = 4;

export interface PublicationRef {
  id: number;
  url: string;
  slug: string;
}

export interface RestrictionSyncPorts {
  /** Null when there is no publication with that number. */
  find(id: number): Promise<PublicationRef | null>;
  read(url: string): Promise<RawBulletin>;
  /**
   * Takes the reading of the day: the highest publication seen so far, or null when today was already read or
   * another reading started a while ago. Atomic: only one of several visits gets it.
   */
  claim(firstPublication: number): Promise<number | null>;
  /** The stored bulletins that still talk about today or later. */
  current(today: IsoDate): Promise<{ id: number; url: string }[]>;
  save(bulletin: Bulletin & { id: number; url: string }): Promise<void>;
  finish(result: { lastPublication: number; ok: boolean }): Promise<void>;
}

export interface RestrictionSyncResult {
  lastPublication: number;
  saved: number[];
  /** Bulletins with something to check by hand. */
  toReview: number[];
  failures: number;
}

async function inBatches<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
}

/** Null when there is nothing to do now. */
export async function syncRestrictions(ports: RestrictionSyncPorts, today: IsoDate): Promise<RestrictionSyncResult | null> {
  const last = await ports.claim(FIRST_PUBLICATION);
  if (last === null) return null;
  const result: RestrictionSyncResult = { lastPublication: last, saved: [], toReview: [], failures: 0 };
  const failed = (what: string, e: unknown) => {
    result.failures++;
    console.error(`cargo restrictions: ${what}`, e);
  };

  // By number: a current bulletin found again by the search is read once.
  const candidates = new Map<number, { id: number; url: string; expected: boolean }>();
  for (const { id, url } of await ports.current(today)) candidates.set(id, { id, url, expected: true });
  const numbers = Array.from({ length: SEARCH_SPAN * 2 + 1 }, (_, i) => last - SEARCH_SPAN + i);
  await inBatches(numbers, async (id) => {
    try {
      const found = await ports.find(id);
      if (!found) return;
      result.lastPublication = Math.max(result.lastPublication, id);
      if (mayBeBulletin(found.slug) && !candidates.has(id)) candidates.set(id, { id, url: found.url, expected: isBulletin(found.slug) });
    } catch (e) {
      failed(`publication ${id} could not be looked up`, e);
    }
  });

  await inBatches([...candidates.values()].sort((a, b) => a.id - b.id), async ({ id, url, expected }) => {
    try {
      const raw = await ports.read(url);
      // A press release about the restrictions has no schedule: it is not a bulletin that failed.
      if (raw.rows.length === 0 && !expected) return;
      const bulletin = readBulletin(raw);
      await ports.save({ ...bulletin, id, url });
      result.saved.push(id);
      if (bulletin.problems.length > 0) result.toReview.push(id);
    } catch (e) {
      failed(`bulletin ${id} could not be read`, e);
    }
  });

  await ports.finish({ lastPublication: result.lastPublication, ok: result.failures === 0 });
  return result;
}
