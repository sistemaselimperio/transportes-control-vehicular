"use client";

import { Copy, FileDown, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { deleteSharedDocumentAction, getSharedSignatureAction } from "../application/document-actions";
import type { SharedDocumentView } from "../application/document-queries";
import { specLogoPath } from "../domain/document-kinds";
import type { DocumentCompany } from "../domain/document-types";
import type { LiquidacionCalc } from "../domain/liquidation";
import { isEditableShared, liquidationInputFromShared, signingPath } from "../domain/shared-document";
import { SharedLiquidationEditor } from "./shared-liquidation-editor";
import { signableDocFor } from "./special-docs";

/** "Para firmar": the links shared with workers, with their signed status. */
export function DocumentSharedTab({
  shared,
  companies,
  isleroLogoUrl,
  onCopy,
  onDone,
  onError,
}: {
  shared: readonly SharedDocumentView[];
  companies: readonly DocumentCompany[];
  isleroLogoUrl: string | null;
  onCopy: (url: string) => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState<SharedDocumentView | null>(null);
  const [deleting, setDeleting] = useState<SharedDocumentView | null>(null);

  const download = async (s: SharedDocumentView) => {
    try {
      const ui = signableDocFor(s.kind);
      if (!ui?.share) throw new Error(`Tipo de documento desconocido: ${s.kind}`);
      // Links shared before some fields existed get their defaults, as the editor does.
      const data = s.kind === "liquidacion" ? { input: liquidationInputFromShared(s.data), calc: s.data.calc as LiquidacionCalc } : s.data;
      const logo = specLogoPath(s.kind, (data as { input: unknown }).input, { companies, isleroLogoPath: isleroLogoUrl }) ?? null;
      let firma: string | null = null;
      if (s.signedAt) {
        const result = await getSharedSignatureAction(s.id);
        if (!result.ok) throw new Error(result.error);
        firma = result.value.firma;
      }
      await ui.share.downloadPdf(data, logo, firma);
    } catch {
      onError("No se pudo generar el PDF.");
    }
  };

  if (shared.length === 0) {
    return <div className="panel p-8 text-center text-sm text-muted-foreground">Aún no has compartido documentos. Usa «Compartir» al generar una liquidación o una entrega de dotación.</div>;
  }

  return (
    <>
      <div className="space-y-2">
        {shared.map((s) => (
          <div key={s.id} className="panel flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="space-y-0.5">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {s.employeeName}
                <span className="rounded-md border px-2 py-0.5 text-xs font-normal first-letter:uppercase">{signableDocFor(s.kind)?.spec.label ?? s.kind}</span>
                {s.signedAt ? (
                  <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-normal">Firmada · {formatDisplayDate(s.signedAt)}</span>
                ) : (
                  <span className="rounded-md border px-2 py-0.5 text-xs font-normal">Pendiente</span>
                )}
                {!s.signedAt && (
                  <span className="rounded-md border px-2 py-0.5 text-xs font-normal text-muted-foreground">{s.expired ? "Vencido" : `Vence ${s.expiresAtTime}`}</span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">Compartida: {formatDisplayDate(s.createdAt)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 px-3 md:h-8" onClick={() => onCopy(`${window.location.origin}${signingPath(s.token)}`)}>
                <Copy aria-hidden /> Copiar link
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 px-3 md:h-8" onClick={() => void download(s)}>
                <FileDown aria-hidden /> Descargar PDF
              </Button>
              {isEditableShared({ kind: s.kind, signedAt: s.signedAt }) && (
                <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 px-3 md:h-8" onClick={() => setEditing(s)}>
                  <Pencil aria-hidden /> Editar
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5 px-3 text-destructive md:h-8" onClick={() => setDeleting(s)}>
                <Trash2 aria-hidden /> Eliminar
              </Button>
            </div>
          </div>
        ))}
      </div>

      <SharedLiquidationEditor shared={editing} companies={companies} isleroLogoUrl={isleroLogoUrl} onClose={() => setEditing(null)} onDone={onDone} />
      <ConfirmDeleteDialog
        open={deleting !== null}
        title="Eliminar documento compartido"
        description={deleting?.employeeName}
        warning="El link dejará de funcionar y se perderá la firma guardada."
        action={() => deleteSharedDocumentAction(deleting!.id)}
        onClose={() => setDeleting(null)}
        onDone={onDone}
      />
    </>
  );
}
