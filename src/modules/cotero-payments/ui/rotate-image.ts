/**
 * The image at `url` turned a quarter clockwise, as a new JPEG: scans often come in sideways and the
 * reviewer needs to read them upright. Only the on-screen copy turns; the stored file is untouched.
 */
export async function rotateQuarter(url: string): Promise<Blob> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.height;
    canvas.height = bitmap.width;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas context");
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the rotated page"))), "image/jpeg", 0.9),
    );
  } finally {
    bitmap.close();
  }
}
