"use client";

import { FileText, ImageOff, Loader2, Trash2, Upload } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import { MAX_LOGO_BYTES } from "../domain/company";

/**
 * One logo slot: the current logo (served by a guarded route), and buttons to upload, replace or
 * remove it. The browser only pre-checks the size; the server decides from the bytes.
 */
export function LogoCard({
  title,
  imageSrc,
  logoName,
  isPdf,
  emptyHint,
  upload,
  remove,
  onDone,
}: {
  title: string;
  /** The route that serves the logo; the image is drawn only when there is a logo and it is not a PDF. */
  imageSrc: string;
  logoName: string | null;
  isPdf: boolean;
  emptyHint: string;
  upload: (fd: FormData) => Promise<ActionResult>;
  remove: () => Promise<ActionResult>;
  onDone: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const has = logoName !== null;

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) onDone(result.message);
      else setError(result.error);
    });
  }

  function choose(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      setError("El archivo supera los 4 MB.");
      return;
    }
    const fd = new FormData();
    fd.append("logo", file);
    run(() => upload(fd));
  }

  return (
    <div className="flex gap-4">
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
        {has && !isPdf ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private, guarded route: next/image would proxy it without the session
          <img src={imageSrc} alt={title} className="size-full object-contain" />
        ) : has ? (
          <FileText className="size-7 text-muted-foreground" aria-label="Logo en PDF" />
        ) : (
          <ImageOff className="size-6 text-muted-foreground" aria-label="Sin logo" />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-sm font-medium">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{has ? logoName : "Sin logo"}</p>
        <p className="text-xs text-muted-foreground">PNG, JPG o PDF · máx. 4 MB</p>
        {!has && <p className="text-xs text-warn-foreground">{emptyHint}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <Button type="button" variant={has ? "outline" : "default"} size="sm" className="h-9 gap-1.5 px-3 md:h-8" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Upload className="size-3.5" aria-hidden />}
            {has ? "Cambiar" : "Subir logo"}
          </Button>
          {has && (
            <Button type="button" variant="ghost" size="sm" className="h-9 gap-1.5 px-3 text-destructive md:h-8" disabled={pending} onClick={() => run(remove)}>
              <Trash2 className="size-3.5" aria-hidden />
              Quitar
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
          className="hidden"
          aria-label={`Archivo de ${title}`}
          onChange={(e) => {
            choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
