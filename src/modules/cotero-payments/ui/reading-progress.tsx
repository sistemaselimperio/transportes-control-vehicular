"use client";

import { CheckCircle2, Circle, CircleAlert, FileText, FileX, Loader2, ScanText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { readingFraction, type ReadingFile, type ReadingState } from "./reading-progress-state";

const STEP_LABEL: Record<ReadingState["step"], string> = {
  prepare: "Preparando los archivos",
  read: "Leyendo los recibos",
  check: "Comprobando números de recibo",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The line under a file's name: what is happening to it, or how it ended. */
function fileDetail(file: ReadingFile): string {
  switch (file.status) {
    case "pending":
      return "En espera";
    case "uploading":
      return "Subiendo…";
    case "reading":
      return file.pages && file.page ? `Hoja ${file.page} de ${file.pages}` : "Abriendo…";
    case "done":
      return plural(file.found, "recibo", "recibos");
    case "empty":
      return "Sin recibos";
    case "failed":
      return "No se pudo leer";
  }
}

function FileIcon({ file }: { file: ReadingFile }) {
  const base = "size-4 shrink-0";
  switch (file.status) {
    case "pending":
      return <Circle className={cn(base, "text-muted-foreground/60")} aria-hidden />;
    case "uploading":
    case "reading":
      return <Loader2 className={cn(base, "animate-spin text-brand motion-reduce:animate-none")} aria-hidden />;
    case "done":
      return <CheckCircle2 className={cn(base, "text-brand")} aria-hidden />;
    case "empty":
      return <FileX className={cn(base, "text-muted-foreground")} aria-hidden />;
    case "failed":
      return <CircleAlert className={cn(base, "text-destructive")} aria-hidden />;
  }
}

/** What is going on right now, in one sentence: also what a screen reader announces. */
function currentLine(state: ReadingState): string {
  if (state.step !== "read") return `${STEP_LABEL[state.step]}…`;
  const active = state.files.find((f) => f.status === "uploading" || f.status === "reading");
  if (!active) return `${STEP_LABEL.read}…`;
  if (active.status === "uploading") return `Subiendo ${active.name}…`;
  return active.pages && active.page ? `Leyendo ${active.name} · hoja ${active.page} de ${active.pages}…` : `Abriendo ${active.name}…`;
}

/**
 * The panel shown while the AI reads the picked files: overall progress, the page being read,
 * each file's state and the receipts found so far. Nothing is saved yet, so it can be cancelled.
 */
export function ReadingProgress({ state, onCancel }: { state: ReadingState; onCancel: () => void }) {
  const percent = Math.round(readingFraction(state) * 100);
  const found = state.files.reduce((n, f) => n + f.found, 0);
  const line = currentLine(state);

  return (
    <section
      aria-label="Lectura de recibos"
      className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-md overflow-hidden rounded-xl border bg-card text-sm shadow-soft"
    >
      <div className="flex items-start gap-3 px-4 pt-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand" aria-hidden>
          <ScanText className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">Se están leyendo los archivos</p>
          <p className="mt-0.5 truncate text-muted-foreground" role="status" aria-live="polite">
            {line}
          </p>
        </div>
        {state.step !== "check" && (
          <Button type="button" variant="ghost" className="-mr-2 -mt-1 h-11 shrink-0 px-3 md:h-9" onClick={onCancel}>
            <X aria-hidden />
            Cancelar
          </Button>
        )}
      </div>

      <div className="px-4 pt-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{STEP_LABEL[state.step]}</span>
          <span className="tabular-nums">{percent}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Progreso de la lectura"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out motion-reduce:transition-none"
            style={{ width: `${Math.max(percent, 3)}%` }}
          />
        </div>
      </div>

      <div className="flex gap-3 px-4 py-3">
        <div className="relative h-24 w-[4.5rem] shrink-0 overflow-hidden rounded-md border bg-muted" aria-hidden>
          {state.preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimizable asset */}
              <img src={state.preview} alt="" className="size-full object-cover object-top" />
              <span className="absolute inset-0 animate-pulse bg-brand/15 motion-reduce:animate-none" />
            </>
          ) : (
            <span className="flex size-full items-center justify-center text-muted-foreground">
              <FileText className="size-6" />
            </span>
          )}
        </div>

        <ul className="max-h-24 min-w-0 flex-1 space-y-1.5 overflow-y-auto" aria-label="Archivos">
          {state.files.map((file, i) => (
            <li key={`${i}-${file.name}`} className="flex items-center gap-2">
              <FileIcon file={file} />
              <span className={cn("min-w-0 flex-1 truncate", file.status === "pending" && "text-muted-foreground")} title={file.name}>
                {file.name}
              </span>
              <span
                className={cn(
                  "shrink-0 text-xs tabular-nums",
                  file.status === "failed" ? "text-destructive" : file.status === "done" ? "font-medium text-brand" : "text-muted-foreground",
                )}
              >
                {fileDetail(file)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="border-t bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
        {found > 0 ? (
          <>
            <span className="font-medium text-foreground">{plural(found, "recibo encontrado", "recibos encontrados")}</span> · los revisas antes de
            guardar
          </>
        ) : (
          "Cada hoja tarda unos segundos. Nada se guarda hasta que revises."
        )}
      </p>
    </section>
  );
}
