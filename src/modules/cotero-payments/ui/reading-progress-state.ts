/** Where an import of receipt files stands while the AI reads them. */
export type ReadingStep = "prepare" | "read" | "check";

export type ReadingFileStatus = "pending" | "uploading" | "reading" | "done" | "empty" | "failed";

export type ReadingFile = {
  name: string;
  status: ReadingFileStatus;
  /** The page being read (1-based) and the pages of the file, once known. */
  page: number | null;
  pages: number | null;
  /** Receipts found in this file so far. */
  found: number;
};

export type ReadingState = {
  step: ReadingStep;
  files: ReadingFile[];
  /** An object URL of the page the AI is reading right now. */
  preview: string | null;
};

export function startReading(names: readonly string[]): ReadingState {
  return { step: "prepare", files: names.map((name) => ({ name, status: "pending", page: null, pages: null, found: 0 })), preview: null };
}

export function updateFile(state: ReadingState, index: number, patch: Partial<Omit<ReadingFile, "name">>): ReadingState {
  return { ...state, files: state.files.map((file, i) => (i === index ? { ...file, ...patch } : file)) };
}

const FINISHED: ReadonlySet<ReadingFileStatus> = new Set(["done", "empty", "failed"]);

export const isFinished = (file: ReadingFile) => FINISHED.has(file.status);

/** How far one file is: uploading is a small share, the pages the rest. */
function fileFraction(file: ReadingFile): number {
  if (isFinished(file)) return 1;
  if (file.status === "uploading") return 0.1;
  if (file.status === "reading" && file.page !== null && file.pages) return 0.2 + (0.8 * (file.page - 1)) / file.pages;
  if (file.status === "reading") return 0.2;
  return 0;
}

/** 0 to 1: the files share the reading equally; checking the numbers is the last stretch. */
export function readingFraction(state: ReadingState): number {
  if (state.step === "check") return 1;
  if (state.files.length === 0) return 0;
  const files = state.files.reduce((sum, file) => sum + fileFraction(file), 0) / state.files.length;
  return files * 0.95;
}
