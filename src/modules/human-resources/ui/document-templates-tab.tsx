"use client";

import { FileDown, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { deleteTemplateAction } from "../application/document-actions";
import type { TemplateView } from "../application/document-queries";
import { categoryLabel } from "../domain/document-text";
import type { DocumentCompany } from "../domain/document-types";
import { specialDocFor } from "./special-docs";
import { TemplateForm } from "./template-form";

/** "Documentos base": the templates, with create, edit, use and delete. */
export function DocumentTemplatesTab({
  templates,
  companies,
  creating,
  onCloseCreate,
  onUse,
  onDeleted,
  onDone,
}: {
  templates: readonly TemplateView[];
  companies: readonly DocumentCompany[];
  creating: boolean;
  onCloseCreate: () => void;
  onUse: (template: TemplateView) => void;
  onDeleted: (id: string) => void;
  onDone: (message: string) => void;
}) {
  const [editing, setEditing] = useState<TemplateView | null>(null);
  const [deleting, setDeleting] = useState<TemplateView | null>(null);
  const companyName = (id: string | null) => (id ? (companies.find((c) => c.id === id)?.name ?? "—") : "Todas");

  return (
    <>
      {templates.length === 0 ? (
        <div className="panel p-8 text-center text-sm text-muted-foreground">Aún no hay documentos base. Crea el primero con «Crear nuevo documento».</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => (
            <div key={t.id} className="panel flex flex-col justify-between gap-3 p-4">
              <div className="space-y-1">
                <p className="font-medium">{t.name}</p>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded-md bg-secondary px-2 py-0.5">{categoryLabel(t.category)}</span>
                  <span className="rounded-md border px-2 py-0.5">{companyName(t.companyId)}</span>
                </div>
                <p className="text-[11px] text-muted-foreground">Creado: {formatDisplayDate(t.createdAt)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {/* The special documents do not use the text of their template: they are not edited. */}
                {!specialDocFor(t) && (
                  <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 px-3 md:h-8" onClick={() => setEditing(t)}>
                    <Pencil aria-hidden /> Editar
                  </Button>
                )}
                <Button type="button" size="sm" className="h-9 gap-1.5 px-3 md:h-8" onClick={() => onUse(t)}>
                  <FileDown aria-hidden /> Usar
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5 px-3 text-destructive md:h-8" onClick={() => setDeleting(t)}>
                  <Trash2 aria-hidden /> Eliminar
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <SlideOver open={creating} onOpenChange={(o) => !o && onCloseCreate()} title="Crear nuevo documento base" wide>
        <TemplateForm
          companies={companies}
          onDone={(message) => {
            onCloseCreate();
            onDone(message);
          }}
          onCancel={onCloseCreate}
        />
      </SlideOver>
      <SlideOver open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} title="Editar documento base" description={editing?.name} wide>
        {editing && (
          <TemplateForm
            template={editing}
            companies={companies}
            onDone={(message) => {
              setEditing(null);
              onDone(message);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </SlideOver>
      <ConfirmDeleteDialog
        open={deleting !== null}
        title="Eliminar documento base"
        description={deleting?.name}
        warning="Se borra el documento base. Los PDF ya generados y su historial no se modifican."
        action={() => deleteTemplateAction(deleting!.id)}
        onClose={() => setDeleting(null)}
        onDone={(message) => {
          if (deleting) onDeleted(deleting.id);
          onDone(message);
        }}
      />
    </>
  );
}
