/**
 * An .xlsx is a zip: a 2 MB upload can inflate to gigabytes once ExcelJS unpacks it in memory.
 * The zip's central directory states every entry's uncompressed size, so it is read before loading.
 */
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
/** Set when the real value lives in a zip64 record; no spreadsheet this app reads needs that. */
const ZIP64_MARKER = 0xffffffff;

/** The entry count and total uncompressed size the zip's central directory declares. */
export function zipContents(bytes: Uint8Array): { entries: number; uncompressedBytes: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record is the last 22 bytes, plus a comment of up to 64 KB.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a zip file.");

  const entries = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  let uncompressedBytes = 0;
  for (let n = 0; n < entries; n++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== CENTRAL_HEADER_SIGNATURE) {
      throw new Error("Corrupt zip central directory.");
    }
    const size = view.getUint32(offset + 24, true);
    if (size === ZIP64_MARKER) throw new Error("Zip64 entries are not supported.");
    uncompressedBytes += size;
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
  return { entries, uncompressedBytes };
}

/** Refuses a workbook that would take too much memory to open. */
export function assertSafeXlsx(
  bytes: Uint8Array,
  limits: { maxUncompressedBytes?: number; maxEntries?: number } = {},
): void {
  const { maxUncompressedBytes = 100 * 1024 * 1024, maxEntries = 2_000 } = limits;
  const { entries, uncompressedBytes } = zipContents(bytes);
  if (entries > maxEntries || uncompressedBytes > maxUncompressedBytes) {
    throw new Error("El archivo Excel es demasiado grande para abrirlo.");
  }
}
