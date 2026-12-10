"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { optimizeFile } from "@/modules/documents/ui/optimize-file";
import { renderForReading } from "@/modules/cotero-payments/ui/page-renditions";
import type { CompanyPointRow } from "../domain/company-point";
import { checkRemissionAction, discardTurnUploadsAction, enturnAction, prepareTurnUploadAction } from "../application/turn-actions";
import { readRemission, uploadToStorage } from "./remission-io";
import {
  draftFromReading,
  duplicateRemission,
  newStopDraft,
  pointKeyForRemission,
  reorderDrafts,
  stopDraftProblem,
  toStopPayload,
  type CatalogClient,
  type StopDraft,
} from "./stop-draft";
import { remissionTakenMessage } from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";

/** Stored files that no request kept: the ones of the stops in the list and the one under review. */
const pathsOf = (stops: readonly StopDraft[], current: StopDraft | null) =>
  [...stops, ...(current ? [current] : [])].flatMap((s) => (typeof s.filePath === "string" ? [s.filePath] : []));

/**
 * State and orchestration of the new-request flow: stops are added one by one (pick or read a remission, review it,
 * "Agregar parada") and the whole request is sent together at the end. Nothing is created until the user confirms.
 * Stored files are discarded when a stop is removed or replaced, when the flow is cancelled or when the screen
 * unmounts, unless the request kept them.
 */
export function useEnturnRequest({
  turnDayId,
  clients,
  requireLocation,
  requirePoint,
  points,
  onCreated,
}: {
  turnDayId: number;
  clients: readonly CatalogClient[];
  requireLocation: boolean;
  /** Every stop must pick a company point; preselected from the series of the remission number. */
  requirePoint: boolean;
  points: readonly CompanyPointRow[];
  onCreated?: () => void;
}) {
  const { run, pending } = useTurnAction();
  const [stops, setStops] = useState<readonly StopDraft[]>([]);
  /** The stop under review; null while the user is choosing how to add the next one. */
  const [current, setCurrent] = useState<StopDraft | null>(null);
  const [notes, setNotes] = useState("");
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  /** The remission number of the stop under review is already used by a live request (null: not checked or free). */
  const [taken, setTaken] = useState<string | null>(null);
  /** The number a finished check found free, to say "available" only for exactly that text. */
  const [checkedNumber, setCheckedNumber] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // Only the latest check may answer: typing or closing invalidates the ones in flight.
  const checkSeq = useRef(0);
  const keySeq = useRef(0);
  // The latest values for the unmount cleanup, which must not close over stale state.
  const latest = useRef({ stops, current });
  const previewRef = useRef<string | null>(null);
  useEffect(() => {
    latest.current = { stops, current };
  });
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      const paths = pathsOf(latest.current.stops, latest.current.current);
      if (paths.length > 0) void discardTurnUploadsAction(paths);
    },
    [],
  );

  const nextKey = () => `stop-${++keySeq.current}`;

  function setPreviewBlob(blob: Blob | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = blob ? URL.createObjectURL(blob) : null;
    setPreview(previewRef.current);
  }

  function resetNumberCheck() {
    checkSeq.current += 1;
    setTaken(null);
    setCheckedNumber(null);
    setChecking(false);
  }

  function discard(paths: readonly string[]) {
    if (paths.length > 0) void discardTurnUploadsAction([...paths]);
  }

  /** Closes the review without keeping the stop under it (its file is thrown away). */
  function dropCurrent() {
    discard(pathsOf([], current));
    setCurrent(null);
    setPreviewBlob(null);
    resetNumberCheck();
  }

  /** Forgets everything (the dialog closes or the flow was cancelled). */
  function reset() {
    discard(pathsOf(stops, current));
    setStops([]);
    setCurrent(null);
    setNotes("");
    setPreviewBlob(null);
    resetNumberCheck();
  }

  async function checkNumber(raw: string) {
    // A number typed by hand picks the point of its series too, unless one was already chosen.
    const suggested = pointKeyForRemission(raw, { requirePoint, points });
    if (suggested) setCurrent((c) => (c && c.pointKey === null ? { ...c, pointKey: suggested } : c));
    if (raw.trim() === "") {
      resetNumberCheck();
      return;
    }
    const seq = ++checkSeq.current;
    setChecking(true);
    try {
      const result = await checkRemissionAction(raw);
      if (seq !== checkSeq.current) return;
      const takenNumber = result.ok && result.taken && result.number ? result.number : null;
      setTaken(takenNumber);
      setCheckedNumber(result.ok && !result.taken ? raw.trim() : null);
      if (takenNumber) toast.error(remissionTakenMessage(takenNumber));
    } finally {
      if (seq === checkSeq.current) setChecking(false);
    }
  }

  function startManual() {
    dropCurrent();
    setCurrent(newStopDraft(nextKey()));
  }

  async function readFile(file: File) {
    if (!(ALLOWED_MIME as readonly string[]).includes(file.type)) {
      toast.error("Solo se permiten archivos PDF, JPG, PNG o WebP.");
      return;
    }
    setReading(true);
    try {
      // The AI reads a sharper rendition of the first page BEFORE anything is uploaded: a repeated remission stops here.
      let page: Blob | null = null;
      try {
        page = (await renderForReading(file))[0]?.blob ?? null;
      } catch {
        page = null;
      }
      const result = page ? await readRemission(page) : { ok: false as const, error: "No se pudo abrir el archivo para leerlo." };
      const readNumber = result.ok ? result.draft.remissionNumber.trim() : "";
      if (readNumber !== "") {
        const repeated = duplicateRemission([...stops, { ...newStopDraft("candidate"), remissionNumber: readNumber }]);
        if (repeated) {
          toast.error(`La remisión ${repeated} ya está en otra parada de esta solicitud.`);
          return;
        }
        const check = await checkRemissionAction(readNumber);
        if (check.ok && check.taken) {
          toast.error(remissionTakenMessage(check.number ?? readNumber));
          return;
        }
      }

      // The stored copy is the shrunk one.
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
      // A new file replaces the one of the stop under review (and its reading).
      discard(pathsOf([], current));
      setPreviewBlob(page);
      const key = current?.key ?? nextKey();
      if (result.ok) {
        setCurrent((c) => ({ ...draftFromReading(key, target.path, result.draft, clients, requireLocation, { requirePoint, points }), mapsUrl: c?.mapsUrl ?? "" }));
        void checkNumber(result.draft.remissionNumber);
      } else {
        setCurrent({ ...newStopDraft(key), filePath: target.path });
        resetNumberCheck();
        toast.error(`${result.error} Completa los datos a mano mirando la remisión.`);
      }
    } catch (e) {
      console.error("remission upload failed", e);
      toast.error("No se pudo procesar el archivo. Revisa que no esté dañado e intenta de nuevo.");
    } finally {
      setReading(false);
    }
  }

  function updateCurrent(patch: Partial<StopDraft>) {
    setCurrent((c) => (c ? { ...c, ...patch } : c));
  }

  /** Typing a new remission number clears the "already used" warning until it is checked again. */
  function changeRemissionNumber(value: string) {
    updateCurrent({ remissionNumber: value });
    resetNumberCheck();
  }

  /** The stop under review joins the list; returns the new list, or null (with a toast) when it cannot yet. */
  function commitCurrent(): readonly StopDraft[] | null {
    if (!current) return stops;
    const problem = stopDraftProblem(current, requireLocation, requirePoint);
    if (problem) {
      toast.error(problem);
      return null;
    }
    const next = [...stops, current];
    const repeated = duplicateRemission(next);
    if (repeated) {
      toast.error(`La remisión ${repeated} ya está en otra parada de esta solicitud.`);
      return null;
    }
    if (taken) {
      toast.error(remissionTakenMessage(taken));
      return null;
    }
    return next;
  }

  /** "+ Agregar parada": keeps the stop under review and goes back to choosing the next one. */
  function addStop() {
    const next = commitCurrent();
    if (!next) return;
    setStops(next);
    setCurrent(null);
    setPreviewBlob(null);
    resetNumberCheck();
  }

  /** Takes a stop of the list back to the review to change it (only while no other one is under review). */
  function editStop(key: string) {
    if (current) return;
    const stop = stops.find((s) => s.key === key);
    if (!stop) return;
    setStops(stops.filter((s) => s.key !== key));
    setCurrent(stop);
    resetNumberCheck();
  }

  function removeStop(key: string) {
    const stop = stops.find((s) => s.key === key);
    if (!stop) return;
    discard(pathsOf([stop], null));
    setStops(stops.filter((s) => s.key !== key));
  }

  function moveStop(activeKey: string, overKey: string) {
    setStops((list) => reorderDrafts(list, activeKey, overKey));
  }

  /** Sends the whole request: the stops of the list plus the one under review, when there is one. */
  function submit() {
    const all = commitCurrent();
    if (!all || all.length === 0) return;
    run(
      () => enturnAction({ turnDayId, neededTime: "", notes, stops: all.map(toStopPayload) }),
      () => {
        // The request keeps the files now: forget them (also for the unmount cleanup) without discarding.
        latest.current = { stops: [], current: null };
        setStops([]);
        setCurrent(null);
        setNotes("");
        setPreviewBlob(null);
        resetNumberCheck();
        onCreated?.();
      },
    );
  }

  return {
    stops,
    current,
    notes,
    reading,
    pending,
    busy: reading || pending,
    preview,
    taken,
    checkedNumber,
    checking,
    setNotes,
    readFile,
    startManual,
    updateCurrent,
    changeRemissionNumber,
    checkNumber,
    addStop,
    editStop,
    removeStop,
    moveStop,
    dropCurrent,
    reset,
    submit,
  };
}
