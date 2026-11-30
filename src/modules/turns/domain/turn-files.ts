/**
 * Where the remission files of the turns live: the same bucket as the vehicle files, under their own
 * `turnos/` prefix: `turnos/YYYY/MM/<uuid>.<ext>`.
 */

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TURN_FILE_PATH = new RegExp(`^turnos/\\d{4}/\\d{2}/${UUID}\\.(pdf|jpg|png|webp)$`);

/** The storage path of a new remission file; `date` is the upload day (ISO). */
export function turnFilePath(date: string, id: string, mimeType: string): string {
  const extension = EXTENSIONS[mimeType];
  if (!extension) throw new Error(`Unsupported mime type: ${mimeType}`);
  const [year, month] = date.split("-");
  return `turnos/${year}/${month}/${id}.${extension}`;
}

export const isTurnFilePath = (path: string): boolean => TURN_FILE_PATH.test(path);
