/**
 * A page rendered completely white is a render failure, not a page: pdf.js draws nothing (silently) for
 * images it cannot decode, so a blank result must never reach the AI or replace a stored file. Pure.
 */

/** A channel at or above this counts as paper white. */
const WHITE_FROM = 245;
/** Less than this fraction of inked pixels is blank (a real page has far more than a speck of text). */
const MIN_INK_FRACTION = 0.0005;

/** True when (almost) no pixel of the RGBA buffer is darker than paper white. Transparent pixels are blank. */
export function isBlankPage(rgba: Uint8ClampedArray): boolean {
  const total = rgba.length / 4;
  if (total === 0) return true;
  let inked = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 16) continue;
    if (rgba[i] < WHITE_FROM || rgba[i + 1] < WHITE_FROM || rgba[i + 2] < WHITE_FROM) inked++;
  }
  return inked / total < MIN_INK_FRACTION;
}

/** Reads the canvas back and applies `isBlankPage`. */
export function isBlankCanvas(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width === 0 || canvas.height === 0) return false;
  return isBlankPage(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
}
