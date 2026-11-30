"use client";

import { FileUp, Loader2, PencilLine } from "lucide-react";
import { useRef, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { BTN_WIDE } from "./turn-styles";

export const REMISSION_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

/** The two ways into a new request: pick the remission file (read by the AI) or type the data by hand. */
export function RemissionUpload({
  busy,
  reading,
  onPickFile,
  onManual,
}: {
  busy: boolean;
  reading: boolean;
  onPickFile: (file: File) => void;
  onManual: () => void;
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
          {reading ? "Leyendo la remisión…" : "Subir remisión"}
        </Button>
        <Button variant="outline" className={BTN_WIDE} disabled={busy} onClick={onManual}>
          <PencilLine aria-hidden />
          Agregar a mano
        </Button>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {reading ? "Subiendo y leyendo la remisión, puede tardar unos segundos." : "PDF o foto de la remisión. La solicitud queda pendiente hasta que Leidy le asigne un vehículo."}
      </p>
    </div>
  );
}
