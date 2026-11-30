"use client";

import { FileUp, HandCoins, Loader2, PencilLine, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { optimizeFile } from "@/modules/documents/ui/optimize-file";
import {
  checkReceiptNumbersAction,
  createReceiptsAction,
  discardUploadsAction,
  prepareUploadsAction,
} from "../application/cotero-actions";
import { canonicalName, coteroKey } from "../domain/cotero-identity";
import { normalizeReceiptNumber } from "../domain/receipt-number";
import { applyFleetMatch, matchReceiptFleet, type FleetCandidates } from "../domain/fleet-matching";
import {
  applyImportCotero,
  EMPTY_IMPORT_COTERO,
  findProfileByDocument,
  resolveImportCotero,
  type ImportCotero,
} from "../domain/import-cotero";
import type { ReceiptPayUnit } from "../domain/pay-unit";
import { emptyDraft, type ReceiptDraft } from "../domain/receipt-rules";
import type { CoteroProfileRow } from "../domain/settlement-rows";
import type { Tariffs } from "../domain/tariff";
import { reloadIfStaleDeployment } from "@/lib/stale-deployment";
import { renderForReading } from "./page-renditions";
import { ReadingProgress } from "./reading-progress";
import { rotateQuarter } from "./rotate-image";
import { startReading, updateFile, type ReadingState } from "./reading-progress-state";
import { ReceiptReview, type ReviewItem } from "./receipt-review";
import { useOnWindowFocus, type FleetControl } from "./use-fleet";

/** Uploads straight to storage: a scanned PDF is bigger than a server-action body may be. */
async function uploadToStorage(uploadUrl: string, file: File, signal: AbortSignal): Promise<boolean> {
  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file);
  const res = await fetch(uploadUrl, { method: "PUT", body, headers: { "x-upsert": "false" }, signal });
  return res.ok;
}

/** `readUnits`: per draft, the unit its sheet showed (null when the total box had no unit word). */
type ReadResult = { ok: true; drafts: ReceiptDraft[]; readUnits: Array<ReceiptPayUnit | null> } | { ok: false; error: string };

/** Sends one page rendition to the reader; nothing is saved by this call. A cancelled read throws. */
async function readPage(blob: Blob, signal: AbortSignal): Promise<ReadResult> {
  try {
    const res = await fetch("/api/pagos-coteros/leer", { method: "POST", body: blob, headers: { "Content-Type": "image/jpeg" }, signal });
    const data = (await res.json().catch(() => null)) as { drafts?: ReceiptDraft[]; readUnits?: Array<ReceiptPayUnit | null>; error?: string } | null;
    if (!res.ok || !data?.drafts) return { ok: false, error: data?.error ?? "No se pudo leer la hoja." };
    return { ok: true, drafts: data.drafts, readUnits: data.readUnits ?? [] };
  } catch (e) {
    if (signal.aborted) throw e;
    return { ok: false, error: "No se pudo leer la hoja." };
  }
}

/** Thrown between steps once the reviewer cancels the reading. */
class ReadingCancelled extends Error {}

/** The item with its plates and driver matched against the fleet: near misses corrected, the rest left as read. */
function withFleetMatch(item: ReviewItem, fleet: FleetCandidates): ReviewItem {
  const { draft, corrected } = applyFleetMatch(item.draft, matchReceiptFleet(item.draft, fleet));
  return { ...item, draft, corrected: { ...item.corrected, ...corrected } };
}

const revoke = (items: readonly ReviewItem[]) => items.forEach((i) => i.preview && URL.revokeObjectURL(i.preview));

/**
 * "Leer recibos" and "Agregar a mano": photos or PDFs are stored (one shrunk copy) and read by the AI
 * from a separate sharp rendition of each page; the result opens in the review screen. Nothing is saved
 * until the reviewer confirms there. One import is one cotero, whatever the number of files: the review
 * has a single cotero header that is forced onto every receipt. After saving, the reviewer may go on to
 * settle exactly those receipts (never done on its own).
 */
export function ReceiptImport({
  tariffs,
  profiles,
  today,
  fleet,
  onDone,
  onSettle,
}: {
  tariffs: Tariffs;
  /** The registered coteros: a cédula that belongs to one brings its stored name. */
  profiles: readonly CoteroProfileRow[];
  /** The active fleet the plates and the driver of each receipt are matched against. */
  fleet: FleetControl;
  /** Colombia's current day: the date a receipt typed by hand starts with. */
  today: string;
  onDone: (message: string) => void;
  /** Opens the settlement of `coteroKey` with only `receiptIds` (the ones just saved) selected. */
  onSettle: (coteroKey: string, receiptIds: readonly number[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const keys = useRef(0);
  const [reading, setReading] = useState<ReadingState | null>(null);
  /** Aborts the reading in course (upload and AI calls) when the reviewer cancels it. */
  const abortRef = useRef<AbortController | null>(null);
  /** The object URL the progress panel shows, released as soon as the next page replaces it. */
  const previewRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [existing, setExisting] = useState<ReadonlySet<string>>(new Set());
  const [cotero, setCotero] = useState<ImportCotero>(EMPTY_IMPORT_COTERO);
  /** The receipts just saved, offered for settlement until dismissed. */
  const [saved, setSaved] = useState<{ coteroKey: string; ids: number[]; name: string } | null>(null);
  // The latest items for handlers and the unmount cleanup, which must not close over stale state.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const fleetRef = useRef(fleet.fleet);
  useEffect(() => {
    fleetRef.current = fleet.fleet;
  }, [fleet.fleet]);
  /** Every file stored during this review: the ones no saved receipt ends up using are discarded. */
  const uploadedRef = useRef<string[]>([]);

  // Page images live as object URLs: release them when the screen goes away.
  useEffect(
    () => () => {
      abortRef.current?.abort();
      revoke(itemsRef.current);
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  /** Shows `blob` as the page being read, releasing the previous one. */
  function showPreview(blob: Blob | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = blob ? URL.createObjectURL(blob) : null;
    const preview = previewRef.current;
    setReading((s) => s && { ...s, preview });
  }

  const patchFile = (index: number, patch: Parameters<typeof updateFile>[2]) => setReading((s) => s && updateFile(s, index, patch));

  const nextKey = () => keys.current++;

  /** Reads the fleet again (a driver was registered meanwhile) and matches the receipts under review once more. */
  async function refreshFleet() {
    const next = await fleet.refresh();
    if (next) setItems(itemsRef.current.map((item) => withFleetMatch(item, next)));
  }
  // Back from the drivers section (another tab): the new driver should be found without a click.
  useOnWindowFocus(open, () => void refreshFleet());

  const refreshExisting = useCallback(async (drafts: readonly ReceiptDraft[]) => {
    const numbers = drafts.map((d) => normalizeReceiptNumber(d.receiptNumber)).filter((n): n is string => n !== null);
    if (numbers.length === 0) return;
    const result = await checkReceiptNumbersAction(numbers);
    if (result.ok) setExisting((current) => new Set([...current, ...result.existing]));
  }, []);

  /** Closes the review. Cancelled: every file stored for it goes; saved: only the ones no receipt kept. */
  function close(saved: boolean) {
    const kept = new Set(saved ? itemsRef.current.flatMap((i) => (i.filePath ? [i.filePath] : [])) : []);
    const unused = uploadedRef.current.filter((path) => !kept.has(path));
    if (unused.length > 0) void discardUploadsAction(unused);
    uploadedRef.current = [];
    revoke(itemsRef.current);
    setItems([]);
    setNotes([]);
    setExisting(new Set());
    setCotero(EMPTY_IMPORT_COTERO);
    setOpen(false);
  }

  function startManual() {
    setError(null);
    setSaved(null);
    setCotero(EMPTY_IMPORT_COTERO);
    revoke(itemsRef.current);
    uploadedRef.current = [];
    setItems([{ key: nextKey(), draft: emptyDraft(today), filePath: null, pageNumber: null, preview: null, source: "A mano", corrected: {}, readUnit: null }]);
    setNotes([]);
    setExisting(new Set());
    setOpen(true);
  }

  async function readFiles(files: File[]) {
    setError(null);
    setSaved(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    const stopIfCancelled = () => {
      if (signal.aborted) throw new ReadingCancelled();
    };
    const found: ReviewItem[] = [];
    const problems: string[] = [];
    const uploaded: string[] = [];
    /** The file being uploaded: on a cancel it may already be stored, so it is discarded too. */
    let uploading: string | null = null;
    setReading(startReading(files.map((f) => f.name)));
    try {
      // Which files can be stored: the stored copy is the shrunk one, the AI reads another rendition.
      const ready: Array<{ file: File; stored: File; index: number }> = [];
      for (const [index, file] of files.entries()) {
        if (!(ALLOWED_MIME as readonly string[]).includes(file.type)) {
          problems.push(`${file.name}: solo se permiten PDF, JPG, PNG o WebP.`);
          patchFile(index, { status: "failed" });
          continue;
        }
        const stored = await optimizeFile(file);
        stopIfCancelled();
        if (stored.size > MAX_FILE_BYTES) {
          problems.push(`${file.name}: supera el límite de 4 MB incluso comprimido.`);
          patchFile(index, { status: "failed" });
          continue;
        }
        ready.push({ file, stored, index });
      }
      if (ready.length === 0) {
        setError(problems.join(" ") || "No hay archivos para leer.");
        return;
      }

      const targets = await prepareUploadsAction(ready.map((r) => ({ kind: "receipt", mimeType: r.stored.type, size: r.stored.size })));
      stopIfCancelled();
      if (!targets.ok) {
        setError(targets.error);
        return;
      }
      setReading((s) => s && { ...s, step: "read" });

      for (const [n, { file, stored, index }] of ready.entries()) {
        const target = targets.uploads[n];
        patchFile(index, { status: "uploading" });
        uploading = target.path;
        const storedOk = await uploadToStorage(target.uploadUrl, stored, signal);
        uploading = null;
        if (!storedOk) {
          problems.push(`${file.name}: no se pudo subir el archivo.`);
          patchFile(index, { status: "failed" });
          continue;
        }
        uploaded.push(target.path);
        patchFile(index, { status: "reading" });

        let pages;
        try {
          pages = await renderForReading(file);
        } catch (e) {
          problems.push(`${file.name}: ${e instanceof Error && e.message.startsWith("El PDF") ? e.message : "no se pudo abrir el archivo."}`);
          patchFile(index, { status: "failed" });
          continue;
        }
        stopIfCancelled();

        let readAny = false;
        let fileFound = 0;
        let fileFailed = false;
        for (const page of pages) {
          patchFile(index, { page: page.page, pages: pages.length });
          showPreview(page.blob);
          const result = await readPage(page.blob, signal);
          const source = pages.length > 1 ? `${file.name} · hoja ${page.page}` : file.name;
          const preview = URL.createObjectURL(page.blob);
          if (!result.ok) {
            problems.push(`${source}: ${result.error} Complétalo a mano mirando la hoja.`);
            found.push({ key: nextKey(), draft: emptyDraft(today), filePath: target.path, pageNumber: page.page, preview, source, corrected: {}, readUnit: null });
            readAny = true;
            fileFailed = true;
            continue;
          }
          if (result.drafts.length === 0) {
            problems.push(`${source}: no se encontraron recibos.`);
            URL.revokeObjectURL(preview);
            continue;
          }
          readAny = true;
          fileFound += result.drafts.length;
          patchFile(index, { found: fileFound });
          result.drafts.forEach((draft, n) => {
            // Each card owns its own object URL, so removing one never breaks the others of the same page.
            found.push({
              key: nextKey(),
              draft,
              filePath: target.path,
              pageNumber: page.page,
              preview: n === 0 ? preview : URL.createObjectURL(page.blob),
              source,
              corrected: {},
              readUnit: result.readUnits[n] ?? null,
            });
          });
        }
        patchFile(index, { status: fileFound > 0 ? "done" : fileFailed ? "failed" : "empty" });
        if (!readAny) {
          // Nothing of this file will be saved: its stored copy is not needed.
          void discardUploadsAction([target.path]);
          uploaded.pop();
        }
      }

      if (found.length === 0) {
        if (uploaded.length > 0) void discardUploadsAction(uploaded);
        setError(problems.join(" ") || "No se encontraron recibos en los archivos.");
        return;
      }

      showPreview(null);
      setReading((s) => s && { ...s, step: "check" });
      revoke(itemsRef.current);
      uploadedRef.current = uploaded;
      // What the AI read is matched with the fleet right away: near misses are corrected and badged.
      setItems(found.map((item) => withFleetMatch(item, fleetRef.current)));
      setNotes(problems);
      setExisting(new Set());
      // The cotero of the whole import comes from what was read, in file, page and receipt order.
      const resolved = resolveImportCotero(found.map((i) => i.draft), profiles);
      setCotero({ name: resolved.name, document: resolved.document, payUnit: resolved.payUnit });
      setOpen(true);
      await refreshExisting(found.map((i) => i.draft));
    } catch (e) {
      const stored = uploading ? [...uploaded, uploading] : uploaded;
      if (stored.length > 0) void discardUploadsAction(stored);
      revoke(found);
      // Cancelled by the reviewer: nothing was saved and nothing is left behind, so no message.
      if (signal.aborted) return;
      if (reloadIfStaleDeployment(e)) return;
      console.error("cotero receipt reading failed", e);
      setError("No se pudieron leer los archivos. Revisa que no estén dañados e intenta de nuevo.");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      showPreview(null);
      setReading(null);
    }
  }

  const cancelReading = () => abortRef.current?.abort();

  /** Turns the page image of one receipt upright; the card owns its URL, so the old one is released. */
  async function rotatePreview(key: number) {
    const item = itemsRef.current.find((i) => i.key === key);
    if (!item?.preview) return;
    try {
      const url = URL.createObjectURL(await rotateQuarter(item.preview));
      const still = itemsRef.current.some((i) => i.key === key && i.preview === item.preview);
      if (!still) {
        URL.revokeObjectURL(url);
        return;
      }
      setItems((current) => current.map((i) => (i.key === key ? { ...i, preview: url } : i)));
      URL.revokeObjectURL(item.preview);
    } catch (e) {
      console.error("cotero page rotation failed", e);
    }
  }

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length > 0) void readFiles(files);
  };

  const busy = reading !== null;

  async function save(): Promise<string | null> {
    const result = await createReceiptsAction(
      itemsRef.current.map((i) => ({ ...applyImportCotero(i.draft, cotero), filePath: i.filePath, pageNumber: i.pageNumber })),
    );
    if (!result.ok) return result.error;
    const name = canonicalName(cotero.name);
    const key = coteroKey({ name, document: cotero.document });
    close(true);
    onDone(result.message);
    if (key !== null && result.ids.length > 0) setSaved({ coteroKey: key, ids: result.ids, name });
    return null;
  }

  // The review's "Actualizar sugerencias" also matches the receipts again, not only reloads the list.
  const reviewFleet: FleetControl = { ...fleet, refresh: async () => {
      await refreshFleet();
      return null;
    },
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept="application/pdf,image/jpeg,image/png,image/webp"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={onPick}
      />
      <Button
        className="h-11 px-4 md:h-10"
        disabled={busy}
        onClick={() => input.current?.click()}
        title="La IA lee las fotos o los PDF y te muestra los recibos para revisarlos"
      >
        {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <FileUp aria-hidden />}
        Leer recibos
      </Button>
      <Button variant="outline" className="h-11 px-4 md:h-10" disabled={busy} onClick={startManual}>
        <PencilLine aria-hidden />
        Agregar a mano
      </Button>

      {reading && <ReadingProgress state={reading} onCancel={cancelReading} />}
      {error && (
        <p
          role="alert"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive shadow-soft"
        >
          <span className="min-w-0 flex-1">{error}</span>
          <button type="button" aria-label="Cerrar aviso" className="-m-2 flex size-11 shrink-0 items-center justify-center" onClick={() => setError(null)}>
            <X className="size-4" aria-hidden />
          </button>
        </p>
      )}

      {saved && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-md items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm shadow-soft"
        >
          <span className="min-w-0 flex-1">
            {saved.ids.length === 1 ? "1 recibo guardado" : `${saved.ids.length} recibos guardados`} de {saved.name}.
          </span>
          <Button
            type="button"
            className="h-11 shrink-0 px-3 md:h-9"
            onClick={() => {
              onSettle(saved.coteroKey, saved.ids);
              setSaved(null);
            }}
          >
            <HandCoins aria-hidden />
            Liquidar estos recibos
          </Button>
          <button type="button" aria-label="Cerrar aviso" className="-m-2 flex size-11 shrink-0 items-center justify-center" onClick={() => setSaved(null)}>
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}

      <ReceiptReview
        open={open}
        items={items}
        existingNumbers={existing}
        tariffs={tariffs}
        fleet={reviewFleet}
        notes={notes}
        cotero={cotero}
        coteroKnown={findProfileByDocument(cotero.document, profiles) !== null}
        onCoteroChange={setCotero}
        onChange={setItems}
        onAddManual={() =>
          setItems((current) => [
            ...current,
            { key: nextKey(), draft: emptyDraft(today), filePath: null, pageNumber: null, preview: null, source: "A mano", corrected: {}, readUnit: null },
          ])
        }
        onCheckNumber={(draft) => void refreshExisting([draft])}
        onSave={save}
        onCancel={() => close(false)}
        today={today}
        onRotate={rotatePreview}
      />
    </>
  );
}
