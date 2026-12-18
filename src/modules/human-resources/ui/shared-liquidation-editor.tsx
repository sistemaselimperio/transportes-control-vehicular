"use client";

import { useState, useTransition } from "react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { updateSharedLiquidationAction } from "../application/document-actions";
import type { SharedDocumentView } from "../application/document-queries";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import type { DocumentCompany } from "../domain/document-types";
import { calcLiquidacion, legacyEmpresaId, liquidacionLogoPath, type LiquidacionInput } from "../domain/liquidation";
import { liquidationInputFromShared } from "../domain/shared-document";
import { LiquidacionPreview } from "./liquidation-preview";
import { LiquidacionForm } from "./special-doc-forms";

/** What the editor needs of a liquidation: its id, the person's name and the stored `data` (`{ input }`). */
export interface EditableLiquidation {
  id: string;
  employeeName: string;
  data: Record<string, unknown>;
}

type SaveLiquidation = (id: string, input: unknown) => Promise<ActionResult>;

function EditorBody({ target, save: saveAction, companies, isleroLogoUrl, onClose, onDone }: { target: EditableLiquidation; save: SaveLiquidation; companies: readonly DocumentCompany[]; isleroLogoUrl: string | null; onClose: () => void; onDone: (message: string) => void }) {
  const [input, setInput] = useState<LiquidacionInput>(() => {
    // A row stored before companies were chosen by id opens with the company its old key pointed to.
    const stored = liquidationInputFromShared(target.data);
    return { ...stored, empresaId: legacyEmpresaId(stored, companies) };
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const calc = calcLiquidacion(input);
  const logo = liquidacionLogoPath(input, companies, isleroLogoUrl);

  const save = () => {
    setError(null);
    startTransition(async () => {
      const result = await saveAction(target.id, input);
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

/** The slide-over that edits a liquidation: the form prefilled with the stored input and the live preview. */
export function LiquidationEditor({ target, save, description, companies, isleroLogoUrl, onClose, onDone }: { target: EditableLiquidation | null; save: SaveLiquidation; description: string; companies: readonly DocumentCompany[]; isleroLogoUrl: string | null; onClose: () => void; onDone: (message: string) => void }) {
  return (
    <SlideOver
      open={target !== null}
      onOpenChange={(o) => !o && onClose()}
      title={`Editar liquidación de ${target?.employeeName ?? ""}`}
      description={description}
      wide="xl"
      bodyClassName="flex min-h-0 flex-1 flex-col p-0"
    >
      {target && <EditorBody key={target.id} target={target} save={save} companies={companies} isleroLogoUrl={isleroLogoUrl} onClose={onClose} onDone={onDone} />}
    </SlideOver>
  );
}

/** Edits a liquidation shared by link that the worker has not signed yet; the link stays the same. */
export function SharedLiquidationEditor({ shared, companies, isleroLogoUrl, onClose, onDone }: { shared: SharedDocumentView | null; companies: readonly DocumentCompany[]; isleroLogoUrl: string | null; onClose: () => void; onDone: (message: string) => void }) {
  return <LiquidationEditor target={shared} save={updateSharedLiquidationAction} description="Los cambios se verán en el mismo link que ya compartiste." companies={companies} isleroLogoUrl={isleroLogoUrl} onClose={onClose} onDone={onDone} />;
}
