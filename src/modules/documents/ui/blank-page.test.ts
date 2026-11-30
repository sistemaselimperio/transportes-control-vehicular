import { describe, expect, it } from "vitest";
import { isBlankPage } from "./blank-page";

/** RGBA pixels, `inked` of `total` of them dark gray and the rest opaque white. */
function pixels(total: number, inked: number, ink = 40): Uint8ClampedArray {
  const data = new Uint8ClampedArray(total * 4).fill(255);
  for (let i = 0; i < inked; i++) data.set([ink, ink, ink, 255], i * 4);
  return data;
}

describe("isBlankPage", () => {
  it("is blank when every pixel is white", () => {
    expect(isBlankPage(pixels(10_000, 0))).toBe(true);
  });
  it("is blank when only near-white noise is there", () => {
    expect(isBlankPage(pixels(10_000, 10_000, 250))).toBe(true);
  });
  it("treats fully transparent pixels as blank", () => {
    expect(isBlankPage(new Uint8ClampedArray(10_000 * 4))).toBe(true);
  });
  it("is not blank when a little text is there", () => {
    expect(isBlankPage(pixels(10_000, 100))).toBe(false);
  });
  it("is not blank for a dark page", () => {
    expect(isBlankPage(pixels(10_000, 10_000))).toBe(false);
  });
  it("is blank for an empty buffer", () => {
    expect(isBlankPage(new Uint8ClampedArray(0))).toBe(true);
  });
});
