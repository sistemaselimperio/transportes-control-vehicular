"use client";

import { ChevronDown, FileDown, PenTool, Printer, Share2 } from "lucide-react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { categoryLabel } from "../domain/document-text";
import type { DocumentCompany } from "../domain/document-types";
import { DocumentPicker } from "./document-picker";
import { DocumentText } from "./document-text-view";
import type { DocumentGenerator as Generator } from "./use-document-generator";

const ACTION = "h-11 min-w-0 gap-1.5 px-3 md:h-10";

/**
 * "Generar documento": pick the employee and the base document (in any order), fill the extra text or the form of a
 * special document, see the preview beside it (below on a phone) and download, share, send to Autentic or print.
 */
export function DocumentGeneratorPanel({ open, onOpenChange, g, companies }: { open: boolean; onOpenChange: (open: boolean) => void; g: Generator; companies: readonly DocumentCompany[] }) {
  const { active, template, employee, company, logo, input, text } = g;
  const ready = Boolean(template && employee);

  const hint = !template ? "Elige el documento y el empleado." : !employee ? "Elige el empleado para generar el PDF." : `${employee.fullName} · ${template.name}`;

  return (
    <SlideOver open={open} onOpenChange={onOpenChange} title="Generar documento" wide="2xl">
      {/* data-slot hands this layout the whole panel body (see SlideOver): controls and preview scroll on their own, the action bar stays in view. */}
      <div data-slot="action-form" className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:overflow-hidden">
          <div className="space-y-5 p-5 lg:overflow-y-auto lg:border-r">
            <div className="space-y-1.5">
              <Label htmlFor="gen-template">Documento</Label>
              <DocumentPicker
                id="gen-template"
                label="Documento"
                placeholder="Buscar documento base"
                emptyText="Ningún documento coincide."
                value={template}
                onChange={g.pickTemplate}
                search={g.searchTemplates}
                labelOf={(t) => t.name}
                hintOf={(t) => categoryLabel(t.category)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gen-employee">Empleado</Label>
              <DocumentPicker
                id="gen-employee"
                label="Empleado"
                placeholder="Buscar por nombre o cédula"
                emptyText="Ningún empleado coincide."
                value={employee}
                onChange={g.pickEmployee}
                search={g.searchEmployees}
                labelOf={(e) => e.fullName}
                hintOf={(e) => e.cedula}
              />
            </div>

            {active ? (
              <div className="space-y-3 border-t pt-5">
                <active.Form value={input} onChange={g.setInput} companies={companies} />
              </div>
            ) : (
              <details className="group border-t pt-4">
                <summary className="flex h-11 cursor-pointer list-none items-center justify-between rounded-lg text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                  Agregar texto extra
                  <ChevronDown className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180" aria-hidden />
                </summary>
                <div className="space-y-3 pt-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="extra-text">Texto</Label>
                    <Textarea id="extra-text" rows={4} placeholder="Texto que se agrega solo a este PDF…" value={g.extra} onChange={(e) => g.setExtra(e.target.value)} disabled={!ready} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="extra-pos">Dónde va</Label>
                    <NativeSelect id="extra-pos" value={g.extraPos} onChange={(e) => g.setExtraPos(e.target.value)} disabled={!ready}>
                      <option value="start">Al inicio del documento</option>
                      {g.lines.map((l, i) => (
                        <option key={i} value={String(i)}>
                          Después del renglón {i + 1}: {l.slice(0, 45)}…
                        </option>
                      ))}
                      <option value="end">Al final del documento</option>
                    </NativeSelect>
                  </div>
                  <p className="text-xs text-muted-foreground">No se guarda en el documento base.</p>
                </div>
              </details>
            )}
          </div>

          {/* The preview as a sheet of paper on a tinted desk. */}
          <div className="bg-muted/60 p-4 sm:p-6 lg:overflow-y-auto">
            <p className="mb-3 text-sm font-medium text-muted-foreground">Vista previa</p>
            <article aria-label="Vista previa del documento" className="mx-auto min-h-[32rem] max-w-[46rem] rounded-sm bg-card p-6 text-card-foreground shadow-sm ring-1 ring-foreground/5 sm:p-10">
              {logo && !g.ui && (
                // eslint-disable-next-line @next/next/no-img-element -- a guarded, per-company route; next/image would add nothing
                <img src={logo} alt={`Logo de ${company?.name ?? "la empresa"}`} className="mb-6 h-16 object-contain" />
              )}
              {text && !logo && company && <p className="mb-4 rounded-md bg-warn/40 px-2 py-1.5 text-xs text-warn-foreground">Esta empresa no tiene logo configurado; el documento saldrá sin logo.</p>}
              {active ? (
                <active.Preview input={input} logo={logo} />
              ) : text ? (
                <DocumentText text={text} />
              ) : g.draft ? (
                <div className="text-muted-foreground">
                  <DocumentText text={g.draft} />
                </div>
              ) : (
                <div className="flex min-h-[26rem] items-center justify-center text-center text-sm text-muted-foreground">
                  <p className="max-w-60">{template ? "Elige el empleado para ver el documento con sus datos." : "Elige un documento para ver cómo queda."}</p>
                </div>
              )}
            </article>
          </div>
        </div>

        <div className="shrink-0 border-t bg-popover px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 basis-full truncate text-sm text-muted-foreground sm:flex-1 sm:basis-auto" role="status">
              {hint}
            </p>
            <div className="grid flex-1 grid-cols-3 gap-2 sm:flex sm:flex-none">
              <Button type="button" variant="outline" className={ACTION} disabled={!ready} onClick={() => void g.generatePdf("print")}>
                <Printer aria-hidden /> Imprimir
              </Button>
              {active?.share && (
                <Button type="button" variant="outline" className={ACTION} disabled={!ready || g.sharing} onClick={() => void g.share()}>
                  <Share2 aria-hidden /> Compartir
                </Button>
              )}
              <Button type="button" variant="outline" className={ACTION} disabled={!ready} onClick={() => void g.toAutentic()}>
                <PenTool aria-hidden /> Autentic
              </Button>
            </div>
            <Button type="button" className="h-11 gap-2 px-5 max-sm:w-full md:h-10" disabled={!ready} onClick={() => void g.generatePdf()}>
              <FileDown aria-hidden /> Descargar PDF
            </Button>
          </div>
        </div>
      </div>
    </SlideOver>
  );
}
