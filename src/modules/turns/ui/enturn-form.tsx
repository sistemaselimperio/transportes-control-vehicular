"use client";

import { FileUp, Loader2, PencilLine } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { optimizeFile } from "@/modules/documents/ui/optimize-file";
import { renderForReading } from "@/modules/cotero-payments/ui/page-renditions";
import {
  checkRemissionAction,
  discardTurnUploadsAction,
  enturnAction,
  prepareTurnUploadAction,
} from "../application/turn-actions";
import { PLACE_MAX } from "../application/turn-schemas";
import type { RemissionDraft } from "../application/remission-extractor";
import { AddressInput } from "./address-input";
import { useTurnAction } from "./use-turn-action";

const FIELD = "h-10 md:h-9";

interface Draft extends RemissionDraft {
  neededTime: string;
}

const EMPTY_DRAFT: Draft = { remissionNumber: "", address: "", weightKg: "", neededTime: "" };

/** Uploads straight to storage: a scanned PDF is bigger than a server-action body may be. */
async function uploadToStorage(uploadUrl: string, file: File): Promise<boolean> {
  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file);
  const res = await fetch(uploadUrl, { method: "PUT", body, headers: { "x-upsert": "false" } });
  return res.ok;
}

/** Sends the first page of the remission to the reader; nothing is saved by this call. */
async function readRemission(blob: Blob): Promise<{ ok: true; draft: RemissionDraft } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/enturnamientos/leer", { method: "POST", body: blob, headers: { "Content-Type": "image/jpeg" } });
    const data = (await res.json().catch(() => null)) as { draft?: RemissionDraft; error?: string } | null;
    if (!res.ok || !data?.draft) return { ok: false, error: data?.error ?? "No se pudo leer la remisión." };
    return { ok: true, draft: data.draft };
  } catch {
    return { ok: false, error: "No se pudo leer la remisión." };
  }
}

/**
 * Creates a request. Two ways in: upload the remission (PDF or photo), which the AI reads into a review the
 * user edits and confirms, or type the data by hand (address, weight and hour are required, the remission
 * number is optional). Nothing is created until the user confirms. The vehicle is assigned later by Leidy and
 * the server checks the window and the remission again.
 */
export function EnturnForm({
  turnDayId,
  addresses,
  onDone,
}: {
  turnDayId: number;
  addresses: readonly string[];
  onDone: (message: string) => void;
}) {
  const { run, pending, error } = useTurnAction(onDone);
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  /** The remission number is already used by a live request (null: not checked or free). */
  const [taken, setTaken] = useState<string | null>(null);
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

  function close() {
    discardFile();
    setPreviewBlob(null);
    setDraft(EMPTY_DRAFT);
    setTaken(null);
    setNotice(null);
    setOpen(false);
  }

  async function checkNumber(raw: string) {
    if (raw.trim() === "") {
      setTaken(null);
      return;
    }
    const result = await checkRemissionAction(raw);
    setTaken(result.ok && result.taken && result.number ? result.number : null);
  }

  function startManual() {
    discardFile();
    setPreviewBlob(null);
    setDraft(EMPTY_DRAFT);
    setTaken(null);
    setNotice(null);
    setOpen(true);
  }

  async function readFile(file: File) {
    setNotice(null);
    if (!(ALLOWED_MIME as readonly string[]).includes(file.type)) {
      setNotice("Solo se permiten archivos PDF, JPG, PNG o WebP.");
      return;
    }
    setReading(true);
    try {
      // The stored copy is the shrunk one; the AI reads a sharper rendition of the first page.
      const stored = await optimizeFile(file);
      if (stored.size > MAX_FILE_BYTES) {
        setNotice("El archivo supera el límite de 4 MB incluso comprimido.");
        return;
      }
      const target = await prepareTurnUploadAction({ mimeType: stored.type, size: stored.size });
      if (!target.ok) {
        setNotice(target.error);
        return;
      }
      if (!(await uploadToStorage(target.uploadUrl, stored))) {
        setNotice("No se pudo subir el archivo. Intenta de nuevo.");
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
        void checkNumber(result.draft.remissionNumber);
      } else {
        setDraft((d) => ({ ...d, remissionNumber: "", address: "", weightKg: "" }));
        setTaken(null);
        setNotice(`${result.error} Completa los datos a mano mirando la remisión.`);
      }
      setOpen(true);
    } catch (e) {
      console.error("remission upload failed", e);
      setNotice("No se pudo procesar el archivo. Revisa que no esté dañado e intenta de nuevo.");
    } finally {
      setReading(false);
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void readFile(file);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("turnDayId", String(turnDayId));
    fd.set("destination", draft.address);
    fd.set("weightKg", draft.weightKg);
    fd.set("neededTime", draft.neededTime);
    fd.set("remissionNumber", draft.remissionNumber);
    fd.set("filePath", filePath ?? "");
    run(
      () => enturnAction(fd),
      () => {
        // The request keeps the file now: forget it without discarding.
        setFile(null);
        close();
      },
    );
  }

  const busy = reading || pending;

  return (
    <div className="space-y-3">
      <input
        ref={picker}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={onPick}
      />
      {!open && (
        <div className="flex flex-wrap items-center gap-2">
          <Button className="h-11 px-4 md:h-10" disabled={busy} onClick={() => picker.current?.click()} title="La IA lee la remisión y te muestra los datos para revisarlos">
            {reading ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <FileUp aria-hidden />}
            {reading ? "Leyendo la remisión…" : "Subir remisión"}
          </Button>
          <Button variant="outline" className="h-11 px-4 md:h-10" disabled={busy} onClick={startManual}>
            <PencilLine aria-hidden />
            Agregar a mano
          </Button>
          <p className="text-xs text-muted-foreground">PDF o foto de la remisión. La solicitud queda pendiente hasta que Leidy le asigne un vehículo.</p>
        </div>
      )}

      {notice && (
        <p role="alert" className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
          {notice}
        </p>
      )}

      {open && (
        <form className="space-y-3" onSubmit={onSubmit} aria-label="Revisar la solicitud">
          <p className="text-sm font-medium">{filePath ? "Revisa lo que leyó la IA y corrige lo que haga falta." : "Datos de la solicitud."}</p>
          <div className="grid gap-3 md:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
            {preview && (
              <a
                href={preview}
                target="_blank"
                rel="noopener"
                title="Abrir la remisión en tamaño completo"
                className="block max-h-[70vh] overflow-auto rounded-lg border bg-muted md:self-start"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of the page, not a remote image */}
                <img src={preview} alt="Primera hoja de la remisión (abre en tamaño completo)" className="h-auto w-full" />
              </a>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Remisión" htmlFor="turn-remission" hint={filePath ? undefined : "Opcional"}>
                <Input
                  id="turn-remission"
                  className={FIELD}
                  value={draft.remissionNumber}
                  maxLength={40}
                  autoComplete="off"
                  placeholder="CEM-320"
                  aria-invalid={taken ? true : undefined}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, remissionNumber: e.target.value }));
                    setTaken(null);
                  }}
                  onBlur={(e) => void checkNumber(e.target.value)}
                />
              </Field>
              <Field label="Hora" htmlFor="turn-hour" hint="Opcional">
                <Input
                  id="turn-hour"
                  type="time"
                  className={FIELD}
                  value={draft.neededTime}
                  onChange={(e) => setDraft((d) => ({ ...d, neededTime: e.target.value }))}
                />
              </Field>
              <Field label="Lugar" htmlFor="turn-place" required>
                <AddressInput
                  id="turn-place"
                  className={FIELD}
                  addresses={addresses}
                  value={draft.address}
                  maxLength={PLACE_MAX}
                  required
                  placeholder="Dirección o lugar de entrega"
                  onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))}
                />
              </Field>
              <Field label="Peso (kg)" htmlFor="turn-weight" required>
                <Input
                  id="turn-weight"
                  className={FIELD}
                  inputMode="decimal"
                  value={draft.weightKg}
                  required
                  autoComplete="off"
                  placeholder="4200"
                  onChange={(e) => setDraft((d) => ({ ...d, weightKg: e.target.value }))}
                />
              </Field>
            </div>
          </div>
          {taken && (
            <p role="alert" className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
              La remisión {taken} ya tiene una solicitud activa: no se puede repetir.
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11 px-4 md:h-9" disabled={busy || taken !== null}>
              {pending ? "Enviando…" : "Solicitar"}
            </Button>
            <Button type="button" variant="outline" className="h-11 px-4 md:h-9" disabled={busy} onClick={close}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
