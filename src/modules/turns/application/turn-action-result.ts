/** What a turn server action answers: the shared ActionResult plus the non-blocking warnings of a success. */
export type TurnActionResult = { ok: true; message: string; warnings?: string[] } | { ok: false; error: string };

/** A success with its warnings kept apart from the message (no `warnings` key when there are none). */
export function successResult(message: string, warnings: readonly string[] = []): TurnActionResult {
  return warnings.length > 0 ? { ok: true, message, warnings: [...warnings] } : { ok: true, message };
}
