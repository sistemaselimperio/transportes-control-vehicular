"use client";

import { Check, FileSpreadsheet, Loader2, TriangleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { Field } from "@/components/app/action-form";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmEmployeeImportAction, previewEmployeeImportAction } from "../application/hr-actions";
import type { ImportPreview } from "../application/hr-commands";
import type { ImportBatchRecord } from "../domain/employee";

function formatBatchDate(date: Date): string {
  return new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" }).format(date);
}

/**
 * Imports an Excel file of employees. Step one reads the file and shows what would change; step two
 * saves it in one transaction. The server reads the file again on confirm, so what is saved is never
 * what the preview claimed.
 */
function ImportPanel({ batches, onDone, onCancel }: { batches: readonly ImportBatchRecord[]; onDone: (message: string) => void; onCancel: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, startReading] = useTransition();
  const [saving, startSaving] = useTransition();
  const busy = reading || saving;

  function formData(chosen: File): FormData {
    const fd = new FormData();
    fd.append("file", chosen);
    return fd;
  }

  function choose(chosen: File | null) {
    setFile(chosen);
    setPreview(null);
    setError(null);
    if (!chosen) return;
    startReading(async () => {
      const result = await previewEmployeeImportAction(formData(chosen));
      if (result.ok) setPreview(result.preview);
      else setError(result.error);
    });
  }

  function confirm() {
    if (!file) return;
    setError(null);
    startSaving(async () => {
      const result = await confirmEmployeeImportAction(formData(file));
      if (result.ok) onDone(result.message);
      else setError(result.error);
    });
  }

  return (
    <div data-slot="action-form" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
        <Field
          label="Archivo de empleados"
          htmlFor="employees-file"
          hint="Excel (.xlsx) de hasta 4 MB. La columna «Cédula» es obligatoria y es la clave de cada empleado; la empresa se asigna según el nombre de la pestaña."
        >
          <Input
            id="employees-file"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="h-auto py-2"
            disabled={busy}
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
          />
        </Field>

        {reading && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Leyendo el archivo…
          </p>
        )}

        {preview && (
          <div className="space-y-4" aria-live="polite">
            <p className="text-sm">
              <span className="num font-semibold">{preview.totalRows}</span> filas · <span className="num font-semibold">{preview.creates}</span> nuevos ·{" "}
              <span className="num font-semibold">{preview.updates}</span> se actualizarán
            </p>
            <p className="text-xs text-muted-foreground">
              Los campos vacíos del archivo no borran los datos guardados. Pestañas leídas: {preview.sheets.join(", ")}.
            </p>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {preview.detected.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-md border px-1.5 py-1">
                  <Check className="size-3 text-ok-foreground" aria-hidden />
                  {d}
                </span>
              ))}
              {preview.missing.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-muted-foreground">
                  <TriangleAlert className="size-3" aria-hidden />
                  {d} sin detectar
                </span>
              ))}
            </div>
            {preview.issueCount > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-sm font-semibold">
                  Advertencias <span className="num text-muted-foreground">({preview.issueCount})</span>
                </h3>
                <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border text-sm">
                  {preview.issues.map((i, index) => (
                    <li key={`${i.sheet}-${i.rowNumber}-${index}`} className="px-3 py-2">
                      <span className="text-muted-foreground">
                        {i.sheet}, fila {i.rowNumber}:
                      </span>{" "}
                      {i.message}
                    </li>
                  ))}
                </ul>
                {preview.issueCount > preview.issues.length && <p className="text-xs text-muted-foreground">Se muestran las primeras {preview.issues.length}.</p>}
              </div>
            )}
          </div>
        )}

        {batches.length > 0 && (
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold">Importaciones anteriores</h3>
            <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
              {batches.map((b) => (
                <li key={b.id} className="flex items-start justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{b.fileName}</span>
                    <span className="num text-xs text-muted-foreground">{formatBatchDate(b.createdAt)}</span>
                  </span>
                  <span className="num shrink-0 text-xs text-muted-foreground">
                    {b.createdCount} nuevos · {b.updatedCount} act. · {b.errorCount} adv.
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-3 border-t bg-popover px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="h-11 px-4 md:h-10" onClick={onCancel} disabled={saving}>
            Cancelar
          </Button>
          <Button type="button" className="h-11 px-4 md:h-10" onClick={confirm} disabled={busy || !preview}>
            {saving ? "Importando…" : "Confirmar importación"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function EmployeeImport({ batches, onDone }: { batches: readonly ImportBatchRecord[]; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="h-11 px-4 md:h-10" onClick={() => setOpen(true)}>
        <FileSpreadsheet aria-hidden />
        Importar Excel
      </Button>
      <SlideOver open={open} onOpenChange={setOpen} wide title="Importar empleados" description="Revisa antes de guardar: nada se escribe hasta confirmar.">
        <ImportPanel
          batches={batches}
          onCancel={() => setOpen(false)}
          onDone={(message) => {
            onDone(message);
            setOpen(false);
          }}
        />
      </SlideOver>
    </>
  );
}
