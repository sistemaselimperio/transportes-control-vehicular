"use client";

import { useState, useTransition } from "react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { updateSharedLiquidationAction } from "../application/document-actions";
import type { SharedDocumentView } from "../application/document-queries";
import type { DocumentCompany } from "../domain/document-types";
import { calcLiquidacion, legacyEmpresaId, liquidacionLogoPath, type LiquidacionInput } from "../domain/liquidation";
import { liquidationInputFromShared } from "../domain/shared-document";
import { LiquidacionPreview } from "./liquidation-preview";
import { LiquidacionForm } from "./special-doc-forms";

function EditorBody({ shared, companies, isleroLogoUrl, onClose, onDone }: { shared: SharedDocumentView; companies: readonly DocumentCompany[]; isleroLogoUrl: string | null; onClose: () => void; onDone: (message: string) => void }) {
  const [input, setInput] = useState<LiquidacionInput>(() => {
    // A link shared before companies were chosen by id opens with the company its old key pointed to.
    const stored = liquidationInputFromShared(shared.data);
    return { ...stored, empresaId: legacyEmpresaId(stored, companies) };
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const calc = calcLiquidacion(input);
  const logo = liquidacionLogoPath(input, companies, isleroLogoUrl);

  const save = () => {
    setError(null);
    startTransition(async () => {
      const result = await updateSharedLiquidationAction(shared.id, input);
      if (result.ok) {
        onDone(result.message);
        onClose();
      } else setError(result.error);
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
        <LiquidacionForm value={input} onChange={setInput} companies={companies} />
        <LiquidacionPreview input={input} calc={calc} logo={logo} companyName={input.dependencia || undefined} />
      </div>
      <div className="shrink-0 space-y-3 border-t bg-popover px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="h-11 px-4 md:h-10" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="button" className="h-11 px-4 md:h-10" disabled={pending} onClick={save}>
            {pending ? "Guardando…" : "Guardar cambios"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Edits a liquidation shared by link that the worker has not signed yet; the link stays the same. */
export function SharedLiquidationEditor({ shared, companies, isleroLogoUrl, onClose, onDone }: { shared: SharedDocumentView | null; companies: readonly DocumentCompany[]; isleroLogoUrl: string | null; onClose: () => void; onDone: (message: string) => void }) {
  return (
    <SlideOver
      open={shared !== null}
      onOpenChange={(o) => !o && onClose()}
      title={`Editar liquidación de ${shared?.employeeName ?? ""}`}
      description="Los cambios se verán en el mismo link que ya compartiste."
      wide="xl"
      bodyClassName="flex min-h-0 flex-1 flex-col p-0"
    >
      {shared && <EditorBody key={shared.id} shared={shared} companies={companies} isleroLogoUrl={isleroLogoUrl} onClose={onClose} onDone={onDone} />}
    </SlideOver>
  );
}
