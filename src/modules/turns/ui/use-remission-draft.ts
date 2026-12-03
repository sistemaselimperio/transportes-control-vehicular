"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { optimizeFile } from "@/modules/documents/ui/optimize-file";
import { renderForReading } from "@/modules/cotero-payments/ui/page-renditions";
import { checkRemissionAction, discardTurnUploadsAction, enturnAction, prepareTurnUploadAction } from "../application/turn-actions";
import type { RemissionDraft } from "../application/remission-extractor";
import { readRemission, uploadToStorage } from "./remission-io";
import { useTurnAction } from "./use-turn-action";

export interface Draft extends RemissionDraft {
  neededTime: string;
  /** Optional "Observación" of the request. */
  notes: string;
}

const EMPTY_DRAFT: Draft = { remissionNumber: "", address: "", weightKg: "", neededTime: "", notes: "" };

/**
 * State and orchestration of the new-request flow: pick or read a remission, review the draft, submit.
 * Nothing is created until the user confirms. The stored file is discarded when it is replaced, when the
 * review is cancelled or when the screen unmounts, unless a request kept it.
 */
export function useRemissionDraft({ turnDayId, onCreated }: { turnDayId: number; onCreated?: () => void }) {
  const { run, pending } = useTurnAction();
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  /** The remission number is already used by a live request (null: not checked or free). */
  const [taken, setTaken] = useState<string | null>(null);
  /** The number a finished check found free, to say "available" only for exactly that text. */
  const [checkedNumber, setCheckedNumber] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  /** What the AI read, to tell which values the user changed afterwards (null: manual entry or unreadable). */
  const [aiDraft, setAiDraft] = useState<RemissionDraft | null>(null);
  // Only the latest check may answer: typing or closing invalidates the ones in flight.
  const checkSeq = useRef(0);
  // The latest values for the unmount cleanup, which must not close over stale state.
  const filePathRef = useRef<string | null>(null);
  const previewRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      if (filePathRef.current) void discardTurnUploadsAction([filePathRef.current]);
    },
    [],
  );

  function setFile(path: string | null) {
    filePathRef.current = path;
    setFilePath(path);
  }

  function setPreviewBlob(blob: Blob | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = blob ? URL.createObjectURL(blob) : null;
    setPreview(previewRef.current);
  }

  /** Throws the stored file away (it was replaced or the review was cancelled) unless a request kept it. */
  function discardFile() {
    if (filePathRef.current) void discardTurnUploadsAction([filePathRef.current]);
    setFile(null);
  }

  function resetNumberCheck() {
    checkSeq.current += 1;
    setTaken(null);
    setCheckedNumber(null);
    setChecking(false);
  }

  function close() {
    discardFile();
    setPreviewBlob(null);
    setDraft(EMPTY_DRAFT);
    setAiDraft(null);
    resetNumberCheck();
    setOpen(false);
  }

  async function checkNumber(raw: string) {
    if (raw.trim() === "") {
      resetNumberCheck();
      return;
    }
    const seq = ++checkSeq.current;
    setChecking(true);
    try {
      const result = await checkRemissionAction(raw);
      if (seq !== checkSeq.current) return;
      setTaken(result.ok && result.taken && result.number ? result.number : null);
      setCheckedNumber(result.ok && !result.taken ? raw.trim() : null);
    } finally {
      if (seq === checkSeq.current) setChecking(false);
    }
  }

  function startManual() {
    discardFile();
    setPreviewBlob(null);
    setDraft(EMPTY_DRAFT);
    setAiDraft(null);
    resetNumberCheck();
    setOpen(true);
  }

  async function readFile(file: File) {
    if (!(ALLOWED_MIME as readonly string[]).includes(file.type)) {
      toast.error("Solo se permiten archivos PDF, JPG, PNG o WebP.");
      return;
    }
    setReading(true);
    try {
      // The stored copy is the shrunk one; the AI reads a sharper rendition of the first page.
      const stored = await optimizeFile(file);
      if (stored.size > MAX_FILE_BYTES) {
        toast.error("El archivo supera el límite de 4 MB incluso comprimido.");
        return;
      }
      const target = await prepareTurnUploadAction({ mimeType: stored.type, size: stored.size });
      if (!target.ok) {
        toast.error(target.error);
        return;
      }
      if (!(await uploadToStorage(target.uploadUrl, stored))) {
        toast.error("No se pudo subir el archivo. Intenta de nuevo.");
        return;
      }
      discardFile();
      setFile(target.path);

      let page: Blob | null = null;
      try {
        page = (await renderForReading(file))[0]?.blob ?? null;
      } catch {
        page = null;
      }
      setPreviewBlob(page);
      const result = page ? await readRemission(page) : { ok: false as const, error: "No se pudo abrir el archivo para leerlo." };
      if (result.ok) {
        setDraft((d) => ({ ...d, ...result.draft }));
        setAiDraft(result.draft);
        void checkNumber(result.draft.remissionNumber);
      } else {
        setDraft((d) => ({ ...d, remissionNumber: "", address: "", weightKg: "" }));
        setAiDraft(null);
        resetNumberCheck();
        toast.error(`${result.error} Completa los datos a mano mirando la remisión.`);
      }
      setOpen(true);
    } catch (e) {
      console.error("remission upload failed", e);
      toast.error("No se pudo procesar el archivo. Revisa que no esté dañado e intenta de nuevo.");
    } finally {
      setReading(false);
    }
  }

  function updateDraft(patch: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...patch }));
  }

  /** Typing a new remission number clears the "already used" warning until it is checked again. */
  function changeRemissionNumber(value: string) {
    updateDraft({ remissionNumber: value });
    resetNumberCheck();
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("turnDayId", String(turnDayId));
    fd.set("destination", draft.address);
    fd.set("weightKg", draft.weightKg);
    fd.set("neededTime", draft.neededTime);
    fd.set("remissionNumber", draft.remissionNumber);
    fd.set("notes", draft.notes);
    fd.set("filePath", filePath ?? "");
    run(
      () => enturnAction(fd),
      () => {
        // The request keeps the file now: forget it without discarding.
        setFile(null);
        close();
        onCreated?.();
      },
    );
  }

  return {
    open,
    reading,
    pending,
    busy: reading || pending,
    draft,
    filePath,
    preview,
    taken,
    checkedNumber,
    checking,
    aiDraft,
    readFile,
    startManual,
    close,
    submit,
    updateDraft,
    changeRemissionNumber,
    checkNumber,
  };
}
