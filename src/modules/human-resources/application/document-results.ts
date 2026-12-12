/** Results of the document actions that hand data back to the screen (the others return an `ActionResult`). */
export type DataResult<T> = { ok: true; value: T } | { ok: false; error: string };
