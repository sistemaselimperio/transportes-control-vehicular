"use client";

import { FileDown, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ActionMenu } from "@/modules/petty-cash/ui/action-menu";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { deleteGeneratedDocumentAction, updateGeneratedLiquidationAction } from "../application/document-actions";
import type { GeneratedDocumentView } from "../application/document-queries";
import { filterHistory } from "../domain/document-lists";
import type { DocumentCompany } from "../domain/document-types";
import { isEditableHistory, planHistoryDownload } from "../domain/history-snapshot";
import { downloadDocumentPdf } from "./document-pdf";
import { ListSearch } from "./document-row-list";
import { LiquidationEditor, type EditableLiquidation } from "./shared-liquidation-editor";
import { specialDocByKey } from "./special-docs";

/**
 * "Historial": the documents already generated, newest first. Downloading rebuilds the PDF with the company logo:
 * a special document from its saved snapshot, any other as its text (rows saved before snapshots existed too).
 */
export function DocumentHistoryTab({
  history,
  companies,
  isleroLogoUrl,
  onDone,
  onError,
}: {
  history: readonly GeneratedDocumentView[];
  companies: readonly DocumentCompany[];
  isleroLogoUrl: string | null;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [term, setTerm] = useState("");
  const [deleting, setDeleting] = useState<GeneratedDocumentView | null>(null);
  const [editing, setEditing] = useState<EditableLiquidation | null>(null);

  const download = async (h: GeneratedDocumentView) => {
    try {
      const plan = planHistoryDownload(h, { companies, isleroLogoUrl });
      const ui = plan.mode === "special" ? specialDocByKey(plan.kind) : undefined;
      if (plan.mode === "special" && ui) await ui.downloadPdf(plan.input, plan.logo);
      else await downloadDocumentPdf({ title: `${h.templateName} — ${h.employeeName}`, text: h.content, logoUrl: plan.logo });
    } catch {
      onError("No se pudo generar el PDF.");
    }
  };

  const shown = filterHistory(history, term);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">Documentos generados</h2>
        <ListSearch value={term} onChange={setTerm} label="Buscar en el historial" placeholder="Buscar por documento, empleado o cédula" className="min-w-0 basis-full sm:ml-auto sm:basis-80" />
      </div>
      <div className="panel">
        {shown.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">{history.length === 0 ? "Todavía no has generado documentos." : "Ningún documento coincide con la búsqueda."}</p>
        ) : (
          <ul className="divide-y">
            {shown.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold" title={h.templateName}>
                    {h.templateName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    <span className="uppercase">{h.employeeName}</span>
                    {h.companyName && ` · ${h.companyName}`}
                    <span className="num"> · {formatDisplayDate(h.createdAt)}</span>
                    {h.updatedAt && (
                      <span className="num" title="Este documento se editó después de generarse">
                        {" "}
                        · Editada {formatDisplayDate(h.updatedAt)}
                        {h.updatedByName && ` por ${h.updatedByName}`}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center justify-end gap-1">
                  <Button type="button" variant="outline" size="sm" className="h-10 gap-1.5 px-3 md:h-8" onClick={() => void download(h)}>
                    <FileDown aria-hidden /> Descargar
                  </Button>
                  <ActionMenu label={`Acciones de ${h.templateName}`} items={[
                      ...(isEditableHistory(h) ? [{ label: "Editar", icon: Pencil, onSelect: () => setEditing({ id: h.id, employeeName: h.employeeName, data: h.data ?? {} }) }] : []),
                      { label: "Eliminar", icon: Trash2, onSelect: () => setDeleting(h), destructive: true },
                    ]} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <LiquidationEditor
        target={editing}
        save={updateGeneratedLiquidationAction}
        description="Se reescribe este registro del historial; el empleado no cambia. Descarga el PDF de nuevo para obtener la versión corregida."
        companies={companies}
        isleroLogoUrl={isleroLogoUrl}
        onClose={() => setEditing(null)}
        onDone={onDone}
      />
      <ConfirmDeleteDialog
        open={deleting !== null}
        title="Eliminar del historial"
        description={deleting ? `${deleting.templateName} — ${deleting.employeeName}` : undefined}
        warning="Se borra este registro del historial. El PDF que ya descargaste no se modifica."
        action={() => deleteGeneratedDocumentAction(deleting!.id)}
        onClose={() => setDeleting(null)}
        onDone={onDone}
      />
    </div>
  );
}
