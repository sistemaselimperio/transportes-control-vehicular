"use client";

import { History, Trash2 } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { deleteGeneratedDocumentAction } from "../application/document-actions";
import type { GeneratedDocumentView } from "../application/document-queries";
import { downloadDocumentPdf } from "./document-pdf";

/** "Historial": the documents already generated, to download again as plain text on a PDF (without logo, as the legacy app did). */
export function DocumentHistoryTab({ history, onDone, onError }: { history: readonly GeneratedDocumentView[]; onDone: (message: string) => void; onError: (message: string) => void }) {
  const [pending, startTransition] = useTransition();

  const remove = (id: string) =>
    startTransition(async () => {
      const result = await deleteGeneratedDocumentAction(id);
      if (result.ok) onDone(result.message);
      else onError(result.error);
    });

  if (history.length === 0) return <div className="panel p-8 text-center text-sm text-muted-foreground">Todavía no has generado documentos.</div>;

  return (
    <div className="space-y-2">
      {history.map((h) => (
        <div key={h.id} className="panel flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{h.templateName}</p>
            <p className="text-xs text-muted-foreground">
              {h.employeeName}
              {h.companyName ? ` · ${h.companyName}` : ""} · {formatDisplayDate(h.createdAt)}
            </p>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 px-3 md:h-8" onClick={() => void downloadDocumentPdf({ title: `${h.templateName} — ${h.employeeName}`, text: h.content, logoUrl: null })}>
              <History aria-hidden /> Ver / descargar
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5 px-3 text-destructive md:h-8" disabled={pending} onClick={() => remove(h.id)}>
              <Trash2 aria-hidden /> Eliminar
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
