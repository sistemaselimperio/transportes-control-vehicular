"use client";

import { FileUp, Loader2 } from "lucide-react";
import { useRef, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { BTN_WIDE } from "./turn-styles";

export const REMISSION_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

/** The only way into a stop: pick its remission file (PDF or photo), which the AI reads. A stop always has its file. */
export function RemissionUpload({
  busy,
  reading,
  next = false,
  onPickFile,
}: {
  busy: boolean;
  reading: boolean;
  /** The request already has stops: this adds another one. */
  next?: boolean;
  onPickFile: (file: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onPickFile(file);
  }

  return (
    <div className="space-y-2">
      <input ref={picker} type="file" accept={REMISSION_ACCEPT} className="hidden" tabIndex={-1} aria-hidden onChange={onPick} />
      <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Button className={BTN_WIDE} disabled={busy} onClick={() => picker.current?.click()} title="La IA lee la remisión y te muestra los datos para revisarlos">
          {reading ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <FileUp aria-hidden />}
          {reading ? "Leyendo la remisión…" : next ? "Agregar parada con remisión" : "Subir remisión"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {reading ? "Subiendo y leyendo la remisión, puede tardar unos segundos." : "PDF o foto de la remisión. Una solicitud puede tener varias paradas; queda pendiente hasta que Leidy le asigne un vehículo."}
      </p>
    </div>
  );
}
